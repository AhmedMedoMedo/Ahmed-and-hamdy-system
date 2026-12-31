import React, { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import { 
  auth, 
  db, 
  signInWithGoogle, 
  signInWithGoogleRedirect,
  signInAnonymouslyUser,
  logOut, 
  onAuthStateChanged, 
  type User,
  testConnection,
  ensureFirebaseAuth
} from '../firebase';
import { 
  collection, 
  doc, 
  setDoc, 
  deleteDoc, 
  onSnapshot,
  getDocs,
  getDoc,
  query,
  orderBy,
  limit,
  writeBatch
} from 'firebase/firestore';
import type { 
  Merchant, 
  Product, 
  MerchantProductPrice,
  Invoice, 
  Payment, 
  WorkOrder,
  OrderItem,
  OrderStatus,
  InvoiceItem,
  PersonalContact, 
  PersonalTransaction,
  MerchantBalance,
  MonthSummary,
  Expense,
  TrashItem,
  TrashCollectionType,
  SystemLog
} from '../types';
import { 
  getCurrentMonthKey, 
  getMonthKeyFromDate, 
  formatMonthName,
  getTodayDateString,
  generateInvoiceNumber
} from '../utils/formatters';
import {
  getActiveTenantSession,
  isTenantSession,
  getScopedStorageKey,
  getStoreCollectionRef,
  getStoreDocRef
} from '../utils/tenantHelper';

interface AppContextType {
  currentUser: User | null;
  authLoading: boolean;
  cloudConnected: boolean;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  selectedMonth: string;
  setSelectedMonth: (month: string) => void;
  currency: string;
  setCurrency: (c: string) => void;
  storeName: string;
  setStoreName: (s: string) => void;
  
  // Theme Dark / Light mode
  isDarkMode: boolean;
  toggleDarkMode: () => void;

  // Privacy mode (mask monetary totals)
  isPrivacyMode: boolean;
  togglePrivacyMode: () => void;
  
  // Data
  merchants: Merchant[];
  products: Product[];
  merchantPrices: Record<string, MerchantProductPrice>;
  getMerchantLastPrice: (merchantId: string, productId: string) => number | null;
  invoices: Invoice[];
  payments: Payment[];
  expenses: Expense[];
  orders: WorkOrder[];
  pendingOrdersCount: number;
  personalContacts: PersonalContact[];
  personalTransactions: PersonalTransaction[];

  // Summaries & Calculations
  currentMonthSummary: MonthSummary;
  allMonthsArchive: MonthSummary[];
  merchantBalances: Record<string, MerchantBalance>;
  totalAllTimeDebt: number;
  totalAllTimeSales: number;
  totalAllTimeCollections: number;
  totalAllTimeExpenses: number;
  totalAllTimeNetCollections: number;
  debtorMerchantsCount: number;
  
  // Personal finance stats
  personalStats: {
    totalWithdrawals: number;
    totalDeposits: number;
    netBalance: number;
  };

  // Actions
  loginWithGoogle: () => Promise<void>;
  loginWithGoogleRedirect: () => Promise<void>;
  loginAnonymously: () => Promise<void>;
  logoutUser: () => Promise<void>;
  
  // Merchants CRUD
  saveMerchant: (merchant: Omit<Merchant, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => Promise<string>;
  removeMerchant: (id: string) => Promise<void>;

  // Products CRUD
  saveProduct: (product: Omit<Product, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => Promise<string>;
  removeProduct: (id: string) => Promise<void>;

  // Invoices CRUD
  saveInvoice: (invoice: Omit<Invoice, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }, autoAddPayment?: boolean) => Promise<string>;
  removeInvoice: (id: string) => Promise<void>;

  // Payments CRUD
  savePayment: (payment: Omit<Payment, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => Promise<string>;
  removePayment: (id: string) => Promise<void>;

  // Expenses CRUD (مسحوبات ومصروفات تقلل صافي التحصيل)
  saveExpense: (expense: Omit<Expense, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => Promise<string>;
  removeExpense: (id: string) => Promise<void>;

  // Work Orders CRUD & Delivery
  saveWorkOrder: (order: Omit<WorkOrder, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => Promise<WorkOrder>;
  removeWorkOrder: (id: string) => Promise<void>;
  deliverWorkOrder: (
    orderId: string, 
    deliveryItems: { itemId: string; quantityToDeliver: number }[], 
    paymentType: 'debt' | 'paid_full' | 'paid_partial', 
    paidAmountInput?: number, 
    notes?: string,
    fallbackOrder?: WorkOrder,
    discountInput?: number
  ) => Promise<{ invoiceId: string; newStatus: OrderStatus; invoice?: Invoice }>;

  // Personal Contacts CRUD
  savePersonalContact: (contact: Omit<PersonalContact, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => Promise<string>;
  removePersonalContact: (id: string) => Promise<void>;

  // Personal Transactions CRUD
  savePersonalTransaction: (tx: Omit<PersonalTransaction, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => Promise<string>;
  removePersonalTransaction: (id: string) => Promise<void>;

  // Notifications
  toastMessage: string | null;
  showToast: (msg: string, type?: string) => void;

  // Data management
  exportDataJSON: () => string;
  importDataJSON: (jsonStr: string) => Promise<boolean>;
  refreshFromCloud: () => Promise<void>;

  // Security Lock & PIN
  isLocked: boolean;
  unlockSystem: () => void;
  lockSystem: () => void;
  systemPin: string;
  updateSystemPin: (newPin: string) => Promise<void>;
  isPinEnabled: boolean;
  togglePinEnabled: (enabled: boolean) => Promise<void>;

  // Recycle Bin / Soft Delete
  fetchTrashItems: () => Promise<TrashItem[]>;
  restoreItem: (collectionName: TrashCollectionType | string, id: string) => Promise<void>;
  permanentDelete: (collectionName: TrashCollectionType | string, id: string) => Promise<void>;
  emptyTrash: (items: { collectionName: TrashCollectionType | string; id: string }[]) => Promise<void>;

  // Activity Log & System Operations
  currentUserName: string;
  updateCurrentUserName: (name: string) => void;
  updateDeviceName: (newName: string) => Promise<void>;
  systemLogs: SystemLog[];
  logAction: (action: 'add' | 'edit' | 'delete' | 'login', target: string, details: string) => void;

  // Sensory & Auditory Feedback
  triggerSuccessFeedback: () => void;
  triggerErrorFeedback: () => void;

  // PWA Install Prompt
  installPrompt: any;
  promptInstall: () => Promise<void>;
}

const AppContext = createContext<AppContextType | null>(null);

// --- Audio & Haptic Feedback Functions ---
export const triggerSuccessFeedback = () => {
  try {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate([50, 50, 50]);
    }
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (AudioCtx) {
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12); // A5
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.2);
    }
  } catch {}
};

export const triggerErrorFeedback = () => {
  try {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate([100, 50, 100]);
    }
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (AudioCtx) {
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, ctx.currentTime); // A3
      osc.frequency.linearRampToValueAtTime(164.81, ctx.currentTime + 0.18); // E3
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.22);
    }
  } catch {}
};

const STORAGE_KEYS = {
  merchants: 'account_app_merchants',
  products: 'account_app_products',
  merchantPrices: 'account_app_merchant_prices',
  invoices: 'account_app_invoices',
  payments: 'account_app_payments',
  expenses: 'account_app_expenses',
  orders: 'account_app_orders',
  personalContacts: 'account_app_personal_contacts',
  personalTransactions: 'account_app_personal_transactions',
  currency: 'account_app_currency',
  storeName: 'account_app_store_name',
  theme: 'account_app_theme',
};

const makeMerchantPriceKey = (merchantId: string, productId: string): string => {
  const safeM = String(merchantId || '').trim().replace(/[\/\s]+/g, '_');
  const safeP = String(productId || '').trim().replace(/[\/\s]+/g, '_');
  return `${safeM}__${safeP}`.slice(0, 128);
};

// Dedicated SmartScanner cloud store identifier in Firebase Firestore
export const SMARTSCANNER_STORE_ID = 'smartscanner_main_store';
export const SHARED_STORE_ID = SMARTSCANNER_STORE_ID;

// Unique device identifier for per-device cloud name sync
let localDeviceId = '';
try {
  localDeviceId = localStorage.getItem('app_device_id') || '';
  if (!localDeviceId) {
    localDeviceId = 'dev_' + Math.random().toString(36).substring(2, 11);
    localStorage.setItem('app_device_id', localDeviceId);
  }
} catch {
  localDeviceId = 'dev_fallback_' + Math.random().toString(36).substring(2, 9);
}
export { localDeviceId };

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [cloudConnected, setCloudConnected] = useState(false);
  
  // Theme state (Dark Mode / Light Mode — default to Dark Mode for sub-tenants on first open)
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(getScopedStorageKey(STORAGE_KEYS.theme));
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return isTenantSession();
    } catch {
      return isTenantSession();
    }
  });

  const toggleDarkMode = useCallback(() => {
    setIsDarkMode(prev => {
      const next = !prev;
      try {
        localStorage.setItem(getScopedStorageKey(STORAGE_KEYS.theme), next ? 'dark' : 'light');
      } catch {}
      return next;
    });
  }, []);

  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDarkMode]);

  // Privacy mode state (hide/show monetary totals)
  const [isPrivacyMode, setIsPrivacyMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('privacy_mode') === 'true';
    } catch {
      return false;
    }
  });

  const togglePrivacyMode = useCallback(() => {
    setIsPrivacyMode(prev => {
      const next = !prev;
      try {
        localStorage.setItem('privacy_mode', String(next));
      } catch {}
      return next;
    });
  }, []);

  // Security Lock & PIN State
  const [systemPin, setSystemPin] = useState<string>(() => {
    try {
      return localStorage.getItem(getScopedStorageKey('account_app_system_pin')) || '1999';
    } catch {
      return '1999';
    }
  });

  const [isPinEnabled, setIsPinEnabled] = useState<boolean>(() => {
    try {
      const val = localStorage.getItem(getScopedStorageKey('account_app_pin_enabled'));
      if (isTenantSession()) {
        return val === 'true';
      }
      return val !== 'false';
    } catch {
      return !isTenantSession();
    }
  });

  const [isLocked, setIsLocked] = useState<boolean>(() => {
    try {
      const enabledVal = localStorage.getItem(getScopedStorageKey('account_app_pin_enabled'));
      const enabled = isTenantSession() ? enabledVal === 'true' : enabledVal !== 'false';
      if (!enabled) return false;
      return localStorage.getItem(getScopedStorageKey('account_app_pin_verified')) !== 'true';
    } catch {
      return false;
    }
  });

  const unlockSystem = useCallback(() => {
    try {
      localStorage.setItem(getScopedStorageKey('account_app_pin_verified'), 'true');
    } catch {}
    setIsLocked(false);
  }, []);

  const lockSystem = useCallback(() => {
    try {
      localStorage.removeItem(getScopedStorageKey('account_app_pin_verified'));
    } catch {}
    setIsLocked(true);
  }, []);

  const updateSystemPin = useCallback(async (newPin: string) => {
    const cleanPin = (newPin || '').trim();
    if (!cleanPin) return;
    setSystemPin(cleanPin);
    try {
      localStorage.setItem(getScopedStorageKey('account_app_system_pin'), cleanPin);
      localStorage.setItem(getScopedStorageKey('account_app_pin_verified'), 'true');
    } catch {}
    try {
      await setDoc(getStoreDocRef(db, 'config', 'security', SHARED_STORE_ID), {
        pin: cleanPin,
        pinCode: cleanPin,
        isPinEnabled: true,
        updatedAt: new Date().toISOString(),
      }, { merge: true });
    } catch (e) {
      console.warn("Save PIN to Firestore error:", e);
    }
  }, []);

  const togglePinEnabled = useCallback(async (enabled: boolean) => {
    setIsPinEnabled(enabled);
    try {
      localStorage.setItem(getScopedStorageKey('account_app_pin_enabled'), enabled ? 'true' : 'false');
      if (!enabled) {
        setIsLocked(false);
      }
    } catch {}
    try {
      await setDoc(getStoreDocRef(db, 'config', 'security', SHARED_STORE_ID), {
        isPinEnabled: enabled,
        updatedAt: new Date().toISOString(),
      }, { merge: true });
    } catch (e) {
      console.warn("Save PIN enabled to Firestore error:", e);
    }
  }, []);

  const [activeTab, setActiveTab] = useState('dashboard');
  const [selectedMonth, setSelectedMonth] = useState<string>(getCurrentMonthKey());
  const [currency, setCurrency] = useState<string>('ج.م');
  const [storeName, setStoreName] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(getScopedStorageKey(STORAGE_KEYS.storeName));
      if (saved) return saved;
      const session = getActiveTenantSession();
      if (session.isTenant && session.tenantName) return session.tenantName;
    } catch {}
    return 'Ahmed And Hamdy';
  });

  const [merchants, setMerchants] = useState<Merchant[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [merchantPrices, setMerchantPrices] = useState<Record<string, MerchantProductPrice>>({});
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [orders, setOrders] = useState<WorkOrder[]>([]);
  const [personalContacts, setPersonalContacts] = useState<PersonalContact[]>([]);
  const [personalTransactions, setPersonalTransactions] = useState<PersonalTransaction[]>([]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // PWA Install Prompt State & Listener
  const [installPrompt, setInstallPrompt] = useState<any>(null);

  useEffect(() => {
    const handleBeforeInstall = (e: any) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
  }, []);

  const promptInstall = useCallback(async () => {
    if (installPrompt) {
      installPrompt.prompt();
      const { outcome } = await installPrompt.userChoice;
      if (outcome === 'accepted') {
        setInstallPrompt(null);
      }
    }
  }, [installPrompt]);

  // User Name & Activity Log & Presence States
  const [currentUserName, setCurrentUserName] = useState<string>(() => {
    try {
      return localStorage.getItem(getScopedStorageKey('app_user_name')) || 'مستخدم غير معروف';
    } catch {
      return 'مستخدم غير معروف';
    }
  });

  const updateCurrentUserName = useCallback((name: string) => {
    const clean = name.trim() || 'مستخدم غير معروف';
    setCurrentUserName(clean);
    try {
      localStorage.setItem(getScopedStorageKey('app_user_name'), clean);
    } catch {}
  }, []);

  const getActiveOperatorName = useCallback((): string => {
    const cleanDeviceUser = (currentUserName || '').trim();
    const activeSession = getActiveTenantSession();
    return (
      (cleanDeviceUser && cleanDeviceUser !== 'مستخدم غير معروف' ? cleanDeviceUser : '') ||
      (activeSession.isTenant && activeSession.tenantName ? activeSession.tenantName.trim() : '') ||
      (currentUser?.displayName ? currentUser.displayName.trim() : '')
    );
  }, [currentUserName, currentUser]);

  const showToast = useCallback((msg: string, _type?: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(prev => prev === msg ? null : prev);
    }, 3000);
  }, []);

  const updateDeviceName = useCallback(async (newName: string) => {
    try {
      const clean = newName.trim() || 'مستخدم غير معروف';
      
      // Only admin updates global settings doc; tenants store settings in their isolated folder
      if (!isTenantSession()) {
        const settingsRef = doc(db, 'settings', 'global');
        await setDoc(settingsRef, {
          deviceNames: {
            [localDeviceId]: clean
          }
        }, { merge: true });
      }

      // Persist in scoped config/settings (Admin: stores/SHARED_STORE_ID/config/settings, Tenant: tenants/tenantId/config/settings)
      await setDoc(getStoreDocRef(db, 'config', 'settings', SHARED_STORE_ID), {
        deviceNames: {
          [localDeviceId]: clean
        }
      }, { merge: true });

      setCurrentUserName(clean);
      try {
        localStorage.setItem(getScopedStorageKey('app_user_name'), clean);
      } catch {}

      showToast('تم حفظ اسم الجهاز في السحابة بنجاح');
    } catch (err) {
      console.warn('Error updating device name:', err);
      showToast('خطأ في حفظ اسم الجهاز');
    }
  }, [showToast]);

  const [systemLogs, setSystemLogs] = useState<SystemLog[]>([]);

  // Optimistic UI, non-blocking logAction
  const logAction = useCallback((action: 'add' | 'edit' | 'delete' | 'login', target: string, details: string) => {
    try {
      const id = `log_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const now = new Date().toISOString();
      const userName = (currentUserName || '').trim() || 'مستخدم غير معروف';
      const logRecord: SystemLog = {
        id,
        userName,
        action,
        target,
        details,
        timestamp: now,
      };

      setSystemLogs(prev => [logRecord, ...prev.slice(0, 99)]);

      setDoc(getStoreDocRef(db, 'system_logs', id, SHARED_STORE_ID), logRecord)
        .catch(err => console.warn('Offline Sync log:', err));
    } catch (err) {
      console.warn('logAction error:', err);
    }
  }, [currentUserName]);

  // 1. Initial local load (Strictly sanitizing any mock sample data & scoped per tenant)
  useEffect(() => {
    try {
      const storedCurr = localStorage.getItem(getScopedStorageKey(STORAGE_KEYS.currency));
      if (storedCurr) setCurrency(storedCurr);

      const storedStore = localStorage.getItem(getScopedStorageKey(STORAGE_KEYS.storeName));
      if (storedStore) {
        setStoreName(storedStore);
      } else {
        const session = getActiveTenantSession();
        if (session.isTenant && session.tenantName) {
          setStoreName(session.tenantName);
        }
      }

      const m = localStorage.getItem(getScopedStorageKey(STORAGE_KEYS.merchants));
      if (m) {
        const parsed: Merchant[] = JSON.parse(m);
        // Exclude fake sample merchants & deleted items
        const clean = parsed.filter(item => 
          !item.isDeleted &&
          item.id !== 'm_1' && item.id !== 'm_2' && item.id !== 'm_3' &&
          !item.name.includes('الحاج محمود') && !item.name.includes('التاجر أبو كريم')
        );
        setMerchants(clean);
      } else {
        setMerchants([]);
      }

      const p = localStorage.getItem(getScopedStorageKey(STORAGE_KEYS.products));
      if (p) {
        const parsed: Product[] = JSON.parse(p);
        const clean = parsed.filter(item => !item.isDeleted && item.id !== 'prod_1' && item.id !== 'prod_2' && item.id !== 'prod_3' && item.id !== 'prod_4');
        setProducts(clean);
      } else {
        setProducts([]);
      }

      const mp = localStorage.getItem(getScopedStorageKey(STORAGE_KEYS.merchantPrices));
      if (mp) {
        const parsed: Record<string, MerchantProductPrice> = JSON.parse(mp);
        setMerchantPrices(parsed && typeof parsed === 'object' ? parsed : {});
      } else {
        setMerchantPrices({});
      }

      const inv = localStorage.getItem(getScopedStorageKey(STORAGE_KEYS.invoices));
      if (inv) {
        const parsed: Invoice[] = JSON.parse(inv);
        setInvoices(parsed.filter(item => !item.isDeleted));
      } else {
        setInvoices([]);
      }

      const pay = localStorage.getItem(getScopedStorageKey(STORAGE_KEYS.payments));
      if (pay) {
        const parsed: Payment[] = JSON.parse(pay);
        setPayments(parsed.filter(item => !item.isDeleted));
      } else {
        setPayments([]);
      }

      const exp = localStorage.getItem(getScopedStorageKey(STORAGE_KEYS.expenses));
      if (exp) {
        const parsed: Expense[] = JSON.parse(exp);
        setExpenses(parsed.filter(item => !item.isDeleted));
      } else {
        setExpenses([]);
      }

      const ord = localStorage.getItem(getScopedStorageKey(STORAGE_KEYS.orders));
      if (ord) {
        const parsed: WorkOrder[] = JSON.parse(ord);
        setOrders(parsed.filter(item => !item.isDeleted));
      } else {
        setOrders([]);
      }

      const pc = localStorage.getItem(getScopedStorageKey(STORAGE_KEYS.personalContacts));
      if (pc) {
        const parsed: PersonalContact[] = JSON.parse(pc);
        const clean = parsed.filter(item => !item.isDeleted && item.id !== 'pc_1');
        setPersonalContacts(clean);
      } else {
        setPersonalContacts([]);
      }

      const pt = localStorage.getItem(getScopedStorageKey(STORAGE_KEYS.personalTransactions));
      if (pt) {
        const parsed: PersonalTransaction[] = JSON.parse(pt);
        setPersonalTransactions(parsed.filter(item => !item.isDeleted));
      } else {
        setPersonalTransactions([]);
      }
    } catch (e) {
      console.error("Local storage load error:", e);
    }
  }, []);

  // Sync to local storage for instant offline resilience (scoped per tenant)
  useEffect(() => {
    localStorage.setItem(getScopedStorageKey(STORAGE_KEYS.currency), currency);
    localStorage.setItem(getScopedStorageKey(STORAGE_KEYS.storeName), storeName);
    localStorage.setItem(getScopedStorageKey(STORAGE_KEYS.merchants), JSON.stringify(merchants));
    localStorage.setItem(getScopedStorageKey(STORAGE_KEYS.products), JSON.stringify(products));
    localStorage.setItem(getScopedStorageKey(STORAGE_KEYS.merchantPrices), JSON.stringify(merchantPrices));
    localStorage.setItem(getScopedStorageKey(STORAGE_KEYS.invoices), JSON.stringify(invoices));
    localStorage.setItem(getScopedStorageKey(STORAGE_KEYS.payments), JSON.stringify(payments));
    localStorage.setItem(getScopedStorageKey(STORAGE_KEYS.expenses), JSON.stringify(expenses));
    localStorage.setItem(getScopedStorageKey(STORAGE_KEYS.orders), JSON.stringify(orders));
    localStorage.setItem(getScopedStorageKey(STORAGE_KEYS.personalContacts), JSON.stringify(personalContacts));
    localStorage.setItem(getScopedStorageKey(STORAGE_KEYS.personalTransactions), JSON.stringify(personalTransactions));
  }, [currency, storeName, merchants, products, merchantPrices, invoices, payments, expenses, orders, personalContacts, personalTransactions]);

  // 2. Auth listener, Auto Anonymous Sign-In & Online/Offline Network Listeners
  useEffect(() => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setCloudConnected(false);
    }

    const handleOnline = async () => {
      const user = await ensureFirebaseAuth();
      if (user) {
        setCurrentUser(user);
      }
      const ok = await testConnection();
      setCloudConnected(ok);
      showToast('تمت استعادة الاتصال.. جاري مزامنة البيانات السحابية ☁️');
    };

    const handleOffline = () => {
      setCloudConnected(false);
      showToast('أنت الآن أوفلاين.. النظام يعمل محلياً وسيزامن البيانات لاحقاً 📴');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const unsubscribeAuth = onAuthStateChanged(auth, async (user) => {
      if (user) {
        setCurrentUser(user);
        setAuthLoading(false);
        testConnection().then((ok) => setCloudConnected(ok));
      } else {
        // Automatically authenticate anonymously so all devices sync without manual clicks
        try {
          const anonUser = await ensureFirebaseAuth();
          if (!anonUser) {
            setCurrentUser(null);
            setCloudConnected(false);
          }
          // When anonUser succeeds, onAuthStateChanged fires with the signed-in user
          // and runs testConnection() once without duplicating the server probe.
        } catch (e) {
          console.error("Auto sign-in error:", e);
          setCloudConnected(false);
        } finally {
          setAuthLoading(false);
        }
      }
    });

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      unsubscribeAuth();
    };
  }, [showToast]);

  // 3. Attach Unified Shared Store or Isolated Tenant Firestore Subscriptions
  useEffect(() => {
    if (authLoading || !currentUser) return;
    const unsubs: (() => void)[] = [];
    const tenantActive = isTenantSession();

    const setupStoreListener = <T extends { id: string; isDeleted?: boolean }>(
      subcoll: string, 
      setter: React.Dispatch<React.SetStateAction<T[]>>, 
      storageKey: string,
      filterClean?: (items: T[]) => T[]
    ) => {
      const colRef = getStoreCollectionRef(db, subcoll, SHARED_STORE_ID);
      const scopedStorageKey = getScopedStorageKey(storageKey);
      const unsub = onSnapshot(colRef, (snapshot) => {
        if (!snapshot.metadata.fromCache) {
          setCloudConnected(true);
        }
        let items: T[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          if (!data.isDeleted) {
            items.push({ id: docSnap.id, ...data } as T);
          }
        });
        if (filterClean) {
          items = filterClean(items);
        }
        setter(items);
        try {
          localStorage.setItem(scopedStorageKey, JSON.stringify(items));
        } catch {}
      }, (err) => {
        if (err?.code === 'unavailable') {
          setCloudConnected(false);
        }
        console.warn(`Shared store listener warning on ${subcoll}:`, err);
      });
      unsubs.push(unsub);
    };

    setupStoreListener<Merchant>('merchants', setMerchants, STORAGE_KEYS.merchants, (items) =>
      items.filter(m => m.id !== 'm_1' && m.id !== 'm_2' && m.id !== 'm_3')
    );
    setupStoreListener<Product>('products', setProducts, STORAGE_KEYS.products, (items) =>
      items.filter(p => p.id !== 'prod_1' && p.id !== 'prod_2' && p.id !== 'prod_3' && p.id !== 'prod_4')
    );
    setupStoreListener<Invoice>('invoices', setInvoices, STORAGE_KEYS.invoices);
    setupStoreListener<Payment>('payments', setPayments, STORAGE_KEYS.payments);
    setupStoreListener<Expense>('expenses', setExpenses, STORAGE_KEYS.expenses);
    setupStoreListener<WorkOrder>('orders', setOrders, STORAGE_KEYS.orders);
    setupStoreListener<PersonalContact>('personal_contacts', setPersonalContacts, STORAGE_KEYS.personalContacts);
    setupStoreListener<PersonalTransaction>('personal_transactions', setPersonalTransactions, STORAGE_KEYS.personalTransactions);

    // Real-time merchant-specific last prices subscription (isolated per branch/tenant)
    const mpColRef = getStoreCollectionRef(db, 'merchant_prices', SHARED_STORE_ID);
    const mpStorageKey = getScopedStorageKey(STORAGE_KEYS.merchantPrices);
    const unsubMerchantPrices = onSnapshot(mpColRef, (snapshot) => {
      if (!snapshot.metadata.fromCache) {
        setCloudConnected(true);
      }
      const nextMap: Record<string, MerchantProductPrice> = {};
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        const mId = typeof data.merchantId === 'string' ? data.merchantId : '';
        const pId = typeof data.productId === 'string' ? data.productId : '';
        const price = Number(data.price);
        if (mId && pId && Number.isFinite(price) && price > 0) {
          nextMap[docSnap.id] = {
            id: docSnap.id,
            merchantId: mId,
            productId: pId,
            price,
            updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : '',
            source: data.source === 'order' ? 'order' : 'invoice',
          };
        }
      });
      setMerchantPrices(nextMap);
      try {
        localStorage.setItem(mpStorageKey, JSON.stringify(nextMap));
      } catch {}
    }, (err) => {
      if (err?.code === 'unavailable') {
        setCloudConnected(false);
      }
      console.warn('Shared store listener warning on merchant_prices:', err);
    });
    unsubs.push(unsubMerchantPrices);

    // Real-time security PIN & config subscription (isolated per tenant)
    const secDocRef = getStoreDocRef(db, 'config', 'security', SHARED_STORE_ID);
    const unsubSec = onSnapshot(secDocRef, (snap) => {
      if (snap.exists()) {
        const secData = snap.data();
        const incomingPin = secData?.pin || secData?.pinCode;
        const pinStorageKey = getScopedStorageKey('account_app_system_pin');
        const pinVerifiedKey = getScopedStorageKey('account_app_pin_verified');
        const pinEnabledKey = getScopedStorageKey('account_app_pin_enabled');

        if (incomingPin) {
          const cloudPin = String(incomingPin).trim();
          const localKnownPin = localStorage.getItem(pinStorageKey);

          // If the cloud PIN changed from what was stored locally on this device, force logout & lock immediately!
          if (localKnownPin && localKnownPin !== cloudPin) {
            try {
              localStorage.removeItem(pinVerifiedKey);
              localStorage.setItem(pinStorageKey, cloudPin);
            } catch {}
            setSystemPin(cloudPin);
            setIsLocked(true);
            showToast('تم تغيير رمز الحماية بواسطة المالك، يرجى تسجيل الدخول من جديد');
            return;
          }

          setSystemPin(cloudPin);
          try {
            localStorage.setItem(pinStorageKey, cloudPin);
          } catch {}
        }
        if (typeof secData?.isPinEnabled === 'boolean') {
          setIsPinEnabled(secData.isPinEnabled);
          try {
            localStorage.setItem(pinEnabledKey, secData.isPinEnabled ? 'true' : 'false');
            if (!secData.isPinEnabled) {
              setIsLocked(false);
            } else if (localStorage.getItem(pinVerifiedKey) !== 'true') {
              setIsLocked(true);
            }
          } catch {}
        }
      }
    }, (err) => {
      console.warn("Security config listener warning:", err);
    });
    unsubs.push(unsubSec);

    // Real-time settings subscription for deviceNames sync (global doc only for Admin)
    if (!tenantActive) {
      const settingsGlobalRef = doc(db, 'settings', 'global');
      const unsubSettings = onSnapshot(settingsGlobalRef, (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          if (data.deviceNames && data.deviceNames[localDeviceId]) {
            const cloudName = String(data.deviceNames[localDeviceId]).trim();
            if (cloudName) {
              setCurrentUserName(cloudName);
              try {
                localStorage.setItem(getScopedStorageKey('app_user_name'), cloudName);
              } catch {}
            }
          }
        }
      }, (err) => {
        console.warn("Global settings listener warning:", err);
      });
      unsubs.push(unsubSettings);
    }

    // Store/Tenant-specific config/settings for deviceNames
    const storeSettingsRef = getStoreDocRef(db, 'config', 'settings', SHARED_STORE_ID);
    const unsubStoreSettings = onSnapshot(storeSettingsRef, (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        if (data.deviceNames && data.deviceNames[localDeviceId]) {
          const cloudName = String(data.deviceNames[localDeviceId]).trim();
          if (cloudName) {
            setCurrentUserName(cloudName);
            try {
              localStorage.setItem(getScopedStorageKey('app_user_name'), cloudName);
            } catch {}
          }
        }
      }
    }, (err) => {
      console.warn("Store settings listener warning:", err);
    });
    unsubs.push(unsubStoreSettings);

    // Real-time System Logs Subscription (last 500 entries sorted descending, isolated per tenant)
    const logsQuery = query(
      getStoreCollectionRef(db, 'system_logs', SHARED_STORE_ID),
      orderBy('timestamp', 'desc'),
      limit(500)
    );
    const unsubLogs = onSnapshot(logsQuery, (snap) => {
      const logs: SystemLog[] = [];
      snap.forEach(d => {
        const data = d.data();
        logs.push({
          id: d.id,
          userName: data.userName || 'مستخدم غير معروف',
          action: data.action || 'add',
          target: data.target || '',
          details: data.details || '',
          timestamp: data.timestamp || new Date().toISOString(),
        });
      });
      setSystemLogs(logs);
    }, (err) => {
      console.warn("System logs listener warning:", err);
    });
    unsubs.push(unsubLogs);

    // Seamless one-time migration from legacy 'ahmed_and_hamdy' to 'smartscanner_main_store' (Admin only)
    const checkAndMigrateLegacyStore = async () => {
      if (tenantActive) return;
      const migrationFlagKey = 'ah_legacy_store_migrated_v1';
      try {
        if (localStorage.getItem(migrationFlagKey) === 'true') return;
        const testSnap = await getDocs(
          query(collection(db, 'stores', SMARTSCANNER_STORE_ID, 'invoices'), limit(1))
        );
        if (testSnap.empty) {
          const collectionsToMigrate = ['merchants', 'products', 'invoices', 'payments', 'expenses', 'orders', 'personal_contacts', 'personal_transactions'];
          for (const collName of collectionsToMigrate) {
            const legacySnap = await getDocs(collection(db, 'stores', 'ahmed_and_hamdy', collName));
            for (const docItem of legacySnap.docs) {
              await setDoc(doc(db, 'stores', SMARTSCANNER_STORE_ID, collName, docItem.id), docItem.data(), { merge: true });
            }
          }
        }
        localStorage.setItem(migrationFlagKey, 'true');
      } catch (err) {
        console.warn("Legacy store migration check notice:", err);
      }
    };

    checkAndMigrateLegacyStore();

    return () => {
      unsubs.forEach(fn => fn());
    };
  }, [authLoading, currentUser, showToast]);

  // Migrate all local state to Firebase Firestore store/tenant folder
  const migrateLocalDataToCloud = async (_uid?: string) => {
    try {
      for (const m of merchants) {
        if (m.id !== 'm_1' && m.id !== 'm_2' && m.id !== 'm_3') {
          await setDoc(getStoreDocRef(db, 'merchants', m.id, SHARED_STORE_ID), m, { merge: true });
        }
      }
      for (const p of products) {
        if (p.id !== 'prod_1' && p.id !== 'prod_2') {
          await setDoc(getStoreDocRef(db, 'products', p.id, SHARED_STORE_ID), p, { merge: true });
        }
      }
      for (const inv of invoices) await setDoc(getStoreDocRef(db, 'invoices', inv.id, SHARED_STORE_ID), inv, { merge: true });
      for (const pay of payments) await setDoc(getStoreDocRef(db, 'payments', pay.id, SHARED_STORE_ID), pay, { merge: true });
      for (const exp of expenses) await setDoc(getStoreDocRef(db, 'expenses', exp.id, SHARED_STORE_ID), exp, { merge: true });
      for (const ord of orders) await setDoc(getStoreDocRef(db, 'orders', ord.id, SHARED_STORE_ID), ord, { merge: true });
      for (const c of personalContacts) await setDoc(getStoreDocRef(db, 'personal_contacts', c.id, SHARED_STORE_ID), c, { merge: true });
      for (const tx of personalTransactions) await setDoc(getStoreDocRef(db, 'personal_transactions', tx.id, SHARED_STORE_ID), tx, { merge: true });
    } catch (e) {
      console.warn("Migration warning:", e);
    }
  };

  // Auth actions
  const loginWithGoogle = async () => {
    try {
      const user = await signInWithGoogle();
      setCurrentUser(user);
      setCloudConnected(true);
      if (user) {
        await migrateLocalDataToCloud(user.uid);
      }
    } catch (e) {
      console.error("Login with Google failed:", e);
      throw e;
    }
  };

  const loginWithGoogleRedirect = async () => {
    await signInWithGoogleRedirect();
  };

  const loginAnonymously = async () => {
    try {
      const user = await signInAnonymouslyUser();
      setCurrentUser(user);
      setCloudConnected(true);
      if (user) {
        await migrateLocalDataToCloud(user.uid);
      }
    } catch (e) {
      console.error("Anonymous cloud login failed:", e);
      throw e;
    }
  };

  const logoutUser = async () => {
    await logOut();
    setCurrentUser(null);
  };

  // Direct manual and boot fetch from Cloud Firestore (isolated per tenant)
  const refreshFromCloud = async () => {
    try {
      showToast('جاري سحب وتحديث البيانات من السحابة... ⏳');
      const user = await ensureFirebaseAuth();
      if (!user) {
        showToast('أنت الآن أوفلاين.. تعذر الاتصال بالسحابة حالياً 📴');
        return;
      }
      const mSnap = await getDocs(getStoreCollectionRef(db, 'merchants', SHARED_STORE_ID));
      const mItems: Merchant[] = [];
      mSnap.forEach(d => {
        const data = d.data();
        if (!data.isDeleted) mItems.push({ id: d.id, ...data } as Merchant);
      });
      const cleanM = mItems.filter(m => m.id !== 'm_1' && m.id !== 'm_2' && m.id !== 'm_3');
      setMerchants(cleanM);
      localStorage.setItem(getScopedStorageKey(STORAGE_KEYS.merchants), JSON.stringify(cleanM));

      const invSnap = await getDocs(getStoreCollectionRef(db, 'invoices', SHARED_STORE_ID));
      const invItems: Invoice[] = [];
      invSnap.forEach(d => {
        const data = d.data();
        if (!data.isDeleted) invItems.push({ id: d.id, ...data } as Invoice);
      });
      setInvoices(invItems);
      localStorage.setItem(getScopedStorageKey(STORAGE_KEYS.invoices), JSON.stringify(invItems));

      const paySnap = await getDocs(getStoreCollectionRef(db, 'payments', SHARED_STORE_ID));
      const payItems: Payment[] = [];
      paySnap.forEach(d => {
        const data = d.data();
        if (!data.isDeleted) payItems.push({ id: d.id, ...data } as Payment);
      });
      setPayments(payItems);
      localStorage.setItem(getScopedStorageKey(STORAGE_KEYS.payments), JSON.stringify(payItems));

      const pSnap = await getDocs(getStoreCollectionRef(db, 'products', SHARED_STORE_ID));
      const pItems: Product[] = [];
      pSnap.forEach(d => {
        const data = d.data();
        if (!data.isDeleted) pItems.push({ id: d.id, ...data } as Product);
      });
      const cleanP = pItems.filter(p => p.id !== 'prod_1' && p.id !== 'prod_2' && p.id !== 'prod_3' && p.id !== 'prod_4');
      setProducts(cleanP);
      localStorage.setItem(getScopedStorageKey(STORAGE_KEYS.products), JSON.stringify(cleanP));

      const mpSnap = await getDocs(getStoreCollectionRef(db, 'merchant_prices', SHARED_STORE_ID));
      const mpMap: Record<string, MerchantProductPrice> = {};
      mpSnap.forEach(d => {
        const data = d.data();
        const mId = typeof data.merchantId === 'string' ? data.merchantId : '';
        const pId = typeof data.productId === 'string' ? data.productId : '';
        const price = Number(data.price);
        if (mId && pId && Number.isFinite(price) && price > 0) {
          mpMap[d.id] = {
            id: d.id,
            merchantId: mId,
            productId: pId,
            price,
            updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : '',
            source: data.source === 'order' ? 'order' : 'invoice',
          };
        }
      });
      setMerchantPrices(mpMap);
      localStorage.setItem(getScopedStorageKey(STORAGE_KEYS.merchantPrices), JSON.stringify(mpMap));

      const expSnap = await getDocs(getStoreCollectionRef(db, 'expenses', SHARED_STORE_ID));
      const expItems: Expense[] = [];
      expSnap.forEach(d => {
        const data = d.data();
        if (!data.isDeleted) expItems.push({ id: d.id, ...data } as Expense);
      });
      setExpenses(expItems);
      localStorage.setItem(getScopedStorageKey(STORAGE_KEYS.expenses), JSON.stringify(expItems));

      const ordSnap = await getDocs(getStoreCollectionRef(db, 'orders', SHARED_STORE_ID));
      const ordItems: WorkOrder[] = [];
      ordSnap.forEach(d => {
        const data = d.data();
        if (!data.isDeleted) ordItems.push({ id: d.id, ...data } as WorkOrder);
      });
      setOrders(ordItems);
      localStorage.setItem(getScopedStorageKey(STORAGE_KEYS.orders), JSON.stringify(ordItems));

      const pcSnap = await getDocs(getStoreCollectionRef(db, 'personal_contacts', SHARED_STORE_ID));
      const pcItems: PersonalContact[] = [];
      pcSnap.forEach(d => {
        const data = d.data();
        if (!data.isDeleted) pcItems.push({ id: d.id, ...data } as PersonalContact);
      });
      setPersonalContacts(pcItems);
      localStorage.setItem(getScopedStorageKey(STORAGE_KEYS.personalContacts), JSON.stringify(pcItems));

      const ptSnap = await getDocs(getStoreCollectionRef(db, 'personal_transactions', SHARED_STORE_ID));
      const ptItems: PersonalTransaction[] = [];
      ptSnap.forEach(d => {
        const data = d.data();
        if (!data.isDeleted) ptItems.push({ id: d.id, ...data } as PersonalTransaction);
      });
      setPersonalTransactions(ptItems);
      localStorage.setItem(getScopedStorageKey(STORAGE_KEYS.personalTransactions), JSON.stringify(ptItems));

      // Fetch security config (isolated per tenant)
      try {
        const secSnap = await getDoc(getStoreDocRef(db, 'config', 'security', SHARED_STORE_ID));
        if (secSnap.exists()) {
          const secData = secSnap.data();
          const incomingPin = secData?.pin || secData?.pinCode;
          const pinStorageKey = getScopedStorageKey('account_app_system_pin');
          const pinVerifiedKey = getScopedStorageKey('account_app_pin_verified');
          const pinEnabledKey = getScopedStorageKey('account_app_pin_enabled');

          if (incomingPin) {
            const pinStr = String(incomingPin).trim();
            const localKnownPin = localStorage.getItem(pinStorageKey);
            if (localKnownPin && localKnownPin !== pinStr) {
              try {
                localStorage.removeItem(pinVerifiedKey);
                localStorage.setItem(pinStorageKey, pinStr);
              } catch {}
              setSystemPin(pinStr);
              setIsLocked(true);
              showToast('تم تغيير رمز الحماية بواسطة المالك، يرجى تسجيل الدخول من جديد');
            } else {
              setSystemPin(pinStr);
              localStorage.setItem(pinStorageKey, pinStr);
            }
          }
          if (typeof secData?.isPinEnabled === 'boolean') {
            setIsPinEnabled(secData.isPinEnabled);
            localStorage.setItem(pinEnabledKey, secData.isPinEnabled ? 'true' : 'false');
          }
        }
      } catch (err) {
        console.warn("Security fetch warning in refreshFromCloud:", err);
      }

      showToast(
        isTenantSession()
          ? 'تمت المزامنة بنجاح! متصل بمساحة عملك السحابية المعزولة ☁️'
          : 'تمت المزامنة بنجاح! متصل بسحابة المحل الموحدة ☁️'
      );
    } catch (e) {
      console.warn("Refresh from cloud error:", e);
    }
  };

  // --- MERCHANTS CRUD ---
  const saveMerchant = async (data: Omit<Merchant, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => {
    try {
      const now = new Date().toISOString();
      const id = data.id || `m_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const isEdit = Boolean(data.id);
      const record: Merchant = {
        id,
        name: data.name.trim(),
        phone: data.phone || '',
        address: data.address || '',
        notes: data.notes || '',
        createdAt: (data as any).createdAt || now,
        updatedAt: now,
      };

      setMerchants(prev => {
        const idx = prev.findIndex(item => item.id === id);
        if (idx >= 0) {
          const updated = [...prev];
          updated[idx] = record;
          return updated;
        }
        return [record, ...prev];
      });

      setDoc(getStoreDocRef(db, 'merchants', id, SHARED_STORE_ID), record, { merge: true })
        .catch(err => console.warn('Offline Sync:', err));

      logAction(isEdit ? 'edit' : 'add', 'تاجر', `${isEdit ? 'تعديل بيانات التاجر' : 'إضافة تاجر جديد'}: ${record.name}`);
      triggerSuccessFeedback();
      return id;
    } catch (err) {
      triggerErrorFeedback();
      console.warn("Save merchant warning:", err);
      return data.id || '';
    }
  };

  const removeMerchant = async (id: string) => {
    try {
      const merchantToDelete = merchants.find(m => m.id === id);
      setMerchants(prev => prev.filter(m => m.id !== id));
      const deletedBy = getActiveOperatorName();
      setDoc(getStoreDocRef(db, 'merchants', id, SHARED_STORE_ID), {
        isDeleted: true,
        deletedAt: new Date().toISOString(),
        ...(deletedBy ? { deletedBy } : {})
      }, { merge: true }).catch(err => console.warn('Offline Sync:', err));

      logAction('delete', 'تاجر', `حذف التاجر: ${merchantToDelete ? merchantToDelete.name : id}`);
      triggerSuccessFeedback();
    } catch (err) {
      triggerErrorFeedback();
      console.warn("Delete merchant warning:", err);
    }
  };

  // --- PRODUCTS CRUD ---
  const saveProduct = async (data: Omit<Product, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => {
    try {
      const now = new Date().toISOString();
      const id = data.id || `prod_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const isEdit = Boolean(data.id);
      const record: Product = {
        id,
        name: data.name.trim(),
        price: Number(data.price) || 0,
        costPrice: data.costPrice ? Number(data.costPrice) : null,
        unit: data.unit || 'قطعة',
        stock: data.stock !== undefined ? Number(data.stock) : 0,
        notes: data.notes || '',
        createdAt: (data as any).createdAt || now,
        updatedAt: now,
      };

      setProducts(prev => {
        const idx = prev.findIndex(item => item.id === id);
        if (idx >= 0) {
          const updated = [...prev];
          updated[idx] = record;
          return updated;
        }
        return [record, ...prev];
      });

      setDoc(getStoreDocRef(db, 'products', id, SHARED_STORE_ID), record, { merge: true })
        .catch(err => console.warn('Offline Sync:', err));

      logAction(isEdit ? 'edit' : 'add', 'منتج', `${isEdit ? 'تعديل الصنف' : 'إضافة صنف جديد'}: ${record.name} (سعر: ${record.price})`);
      triggerSuccessFeedback();
      return id;
    } catch (err) {
      triggerErrorFeedback();
      console.warn("Save product warning:", err);
      return data.id || '';
    }
  };

  const removeProduct = async (id: string) => {
    try {
      const prodToDelete = products.find(p => p.id === id);
      setProducts(prev => prev.filter(p => p.id !== id));
      const deletedBy = getActiveOperatorName();
      setDoc(getStoreDocRef(db, 'products', id, SHARED_STORE_ID), {
        isDeleted: true,
        deletedAt: new Date().toISOString(),
        ...(deletedBy ? { deletedBy } : {})
      }, { merge: true }).catch(err => console.warn('Offline Sync:', err));

      logAction('delete', 'منتج', `حذف المنتج: ${prodToDelete ? prodToDelete.name : id}`);
      triggerSuccessFeedback();
    } catch (err) {
      triggerErrorFeedback();
      console.warn("Delete product warning:", err);
    }
  };

  // --- MERCHANT-SPECIFIC LAST PRICES ---
  const getMerchantLastPrice = useCallback((merchantId: string, productId: string): number | null => {
    if (!merchantId || !productId) return null;
    const key = makeMerchantPriceKey(merchantId, productId);
    const saved = merchantPrices[key];
    if (saved && Number.isFinite(Number(saved.price)) && Number(saved.price) > 0) {
      return Number(saved.price);
    }

    // Read-only fallback to most recent saved invoice or work order for this merchant + product
    let bestPrice: number | null = null;
    let bestTimestamp = '';

    for (const inv of invoices) {
      if (inv.isDeleted || inv.merchantId !== merchantId || !inv.items?.length) continue;
      const ts = inv.updatedAt || inv.createdAt || inv.date || '';
      for (const it of inv.items) {
        if (it.productId === productId && Number(it.unitPrice) > 0 && ts >= bestTimestamp) {
          bestTimestamp = ts;
          bestPrice = Number(it.unitPrice);
        }
      }
    }

    for (const ord of orders) {
      if (ord.isDeleted || ord.merchantId !== merchantId || !ord.items?.length) continue;
      const ts = ord.updatedAt || ord.createdAt || ord.date || '';
      for (const it of ord.items) {
        if (it.productId === productId && Number(it.unitPrice) > 0 && ts >= bestTimestamp) {
          bestTimestamp = ts;
          bestPrice = Number(it.unitPrice);
        }
      }
    }

    return bestPrice;
  }, [merchantPrices, invoices, orders]);

  const recordMerchantPrices = (
    merchantId: string,
    items: { productId?: string; productName?: string; unitPrice?: number }[],
    source: 'invoice' | 'order',
    timestamp: string
  ) => {
    if (!merchantId || !items || items.length === 0) return;

    const deduped = new Map<string, MerchantProductPrice>();
    for (const item of items) {
      const resolvedProductId =
        (item.productId && item.productId.trim()) ||
        (item.productName
          ? products.find(p => p.name.trim().toLowerCase() === item.productName!.trim().toLowerCase())?.id || ''
          : '');
      const price = Number(item.unitPrice);
      if (!resolvedProductId || !Number.isFinite(price) || price <= 0) continue;

      const key = makeMerchantPriceKey(merchantId, resolvedProductId);
      deduped.set(key, {
        id: key,
        merchantId,
        productId: resolvedProductId,
        price,
        updatedAt: timestamp,
        source,
      });
    }

    if (deduped.size === 0) return;

    const changedRecords: MerchantProductPrice[] = [];
    deduped.forEach((record, key) => {
      if (merchantPrices[key]?.price !== record.price) {
        changedRecords.push(record);
      }
    });

    if (changedRecords.length === 0) return;

    setMerchantPrices(prev => {
      const next = { ...prev };
      for (const record of changedRecords) {
        next[record.id] = record;
      }
      try {
        localStorage.setItem(getScopedStorageKey(STORAGE_KEYS.merchantPrices), JSON.stringify(next));
      } catch {}
      return next;
    });

    for (const record of changedRecords) {
      setDoc(getStoreDocRef(db, 'merchant_prices', record.id, SHARED_STORE_ID), record, { merge: true })
        .catch(err => console.warn('Offline Sync merchant_prices:', err));
    }
  };

  // --- INVOICES CRUD ---
  const saveInvoice = async (
    data: Omit<Invoice, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
    autoAddPayment = true
  ) => {
    try {
      const now = new Date().toISOString();
      const id = data.id || `inv_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const monthKey = data.monthKey || getMonthKeyFromDate(data.date);
      const existingInvoice = data.id ? invoices.find(item => item.id === data.id) : undefined;
      const cleanDeviceUser = (currentUserName || '').trim();
      const activeSession = getActiveTenantSession();
      const activeOperatorName =
        (cleanDeviceUser && cleanDeviceUser !== 'مستخدم غير معروف' ? cleanDeviceUser : '') ||
        (activeSession.isTenant && activeSession.tenantName ? activeSession.tenantName.trim() : '') ||
        (currentUser?.displayName ? currentUser.displayName.trim() : '');
      const resolvedCreatedBy =
        data.createdBy?.trim() ||
        existingInvoice?.createdBy?.trim() ||
        activeOperatorName;

      const record: Invoice = {
        id,
        invoiceNumber: data.invoiceNumber || `فاتورة-${Date.now().toString().slice(-4)}`,
        merchantId: data.merchantId || '',
        merchantName: data.merchantName || '',
        date: data.date,
        monthKey,
        items: (data.items || []).map(it => ({
          id: it.id || `inv_it_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
          productId: it.productId || '',
          productName: it.productName || '',
          quantity: Number(it.quantity) || 0,
          unitPrice: Number(it.unitPrice) || 0,
          total: Number(it.total) || 0,
        })),
        subtotal: Number(data.subtotal) || 0,
        discountType: data.discountType || 'amount',
        discountValue: Number(data.discountValue) || 0,
        discount: Number(data.discount) || 0,
        total: Number(data.total) || 0,
        paidAmount: Number(data.paidAmount) || 0,
        remainingAmount: Number(data.remainingAmount) || 0,
        notes: data.notes || '',
        orderId: data.orderId || '',
        excludeFromStats: data.excludeFromStats !== undefined ? Boolean(data.excludeFromStats) : false,
        ...(resolvedCreatedBy ? { createdBy: resolvedCreatedBy } : {}),
        createdAt: (data as any).createdAt || now,
        updatedAt: now,
      };

      setInvoices(prev => {
        const idx = prev.findIndex(item => item.id === id);
        if (idx >= 0) {
          const updated = [...prev];
          updated[idx] = record;
          return updated;
        }
        return [record, ...prev];
      });

      // Non-blocking background sync to Firestore
      setDoc(getStoreDocRef(db, 'invoices', id, SHARED_STORE_ID), record, { merge: true })
        .catch(err => console.warn('Offline Sync:', err));

      // Save merchant-specific last selling prices without modifying product base prices
      recordMerchantPrices(record.merchantId, record.items, 'invoice', now);

      // Automatically deduct stock for sold items from products collection and local state
      if (record.items && record.items.length > 0) {
        setProducts(prevProducts => {
          const nextProducts = [...prevProducts];
          for (const item of record.items) {
            const pIndex = nextProducts.findIndex(p => 
              (item.productId && p.id === item.productId) || 
              (p.name.trim().toLowerCase() === item.productName.trim().toLowerCase())
            );
            if (pIndex >= 0) {
              const product = nextProducts[pIndex];
              const currentStock = product.stock !== undefined ? product.stock : 0;
              const newStock = Math.max(0, currentStock - (Number(item.quantity) || 0));
              nextProducts[pIndex] = {
                ...product,
                stock: newStock,
                updatedAt: now,
              };

              const prodId = product.id || item.productId;
              if (prodId) {
                setDoc(getStoreDocRef(db, 'products', prodId, SHARED_STORE_ID), {
                  stock: newStock,
                  updatedAt: now,
                }, { merge: true }).catch(err => {
                  console.warn('Offline Sync:', err);
                });
              }
            }
          }
          return nextProducts;
        });
      }

      // Keep linked payment strictly synchronized with invoice paidAmount
      if (autoAddPayment) {
        try {
          const existingLinkedPay = payments.find(p => p.invoiceId === record.id);
          if (record.paidAmount > 0) {
            savePayment({
              ...(existingLinkedPay ? { id: existingLinkedPay.id } : {}),
              merchantId: record.merchantId,
              merchantName: record.merchantName,
              amount: record.paidAmount,
              date: record.date,
              monthKey: record.monthKey,
              paymentMethod: 'كاش',
              notes: `دفعة نقدية مسددة عند استلام الفاتورة رقم ${record.invoiceNumber}`,
              invoiceId: record.id,
            }).catch(err => console.warn('Offline Sync:', err));
          } else if (existingLinkedPay) {
            removePayment(existingLinkedPay.id).catch(err => console.warn('Offline Sync:', err));
          }
        } catch (err) {
          console.warn("Auto payment sync warning:", err);
        }
      }

      const isEdit = Boolean(data.id);
      logAction(
        isEdit ? 'edit' : 'add', 
        'فاتورة', 
        `${isEdit ? 'تعديل فاتورة' : 'إصدار فاتورة جديدة'}: ${record.invoiceNumber} للتاجر ${record.merchantName || 'عميل نقدي'} بقيمة ${record.total} ${currency}`
      );

      triggerSuccessFeedback();
      return id;
    } catch (err) {
      triggerErrorFeedback();
      console.warn("Save invoice warning:", err);
      return data.id || '';
    }
  };

  const removeInvoice = async (id: string) => {
    try {
      const inv = invoices.find(item => item.id === id);

      // 1. Remove the invoice from state and Firestore (Soft Delete)
      const deletedBy = getActiveOperatorName();
      const deletedAt = new Date().toISOString();
      setInvoices(prev => prev.filter(item => item.id !== id));
      setDoc(getStoreDocRef(db, 'invoices', id, SHARED_STORE_ID), {
        isDeleted: true,
        deletedAt,
        ...(deletedBy ? { deletedBy } : {})
      }, { merge: true }).catch(err => console.warn('Offline Sync:', err));

      // 2. Remove any linked payment created alongside this invoice (Soft Delete)
      const linkedPayments = payments.filter(p => p.invoiceId === id);
      if (linkedPayments.length > 0) {
        setPayments(prev => prev.filter(p => p.invoiceId !== id));
        for (const lp of linkedPayments) {
          setDoc(getStoreDocRef(db, 'payments', lp.id, SHARED_STORE_ID), {
            isDeleted: true,
            deletedAt,
            ...(deletedBy ? { deletedBy } : {})
          }, { merge: true }).catch(err => console.warn('Offline Sync:', err));
        }
      }

      // 3. Rollback delivered quantities on the linked Work Order if this invoice came from an order
      if (inv?.orderId) {
        const order = orders.find(o => o.id === inv.orderId);
        if (order) {
          const revertedItems = order.items.map(it => {
            const invItem = inv.items.find(it2 => it2.productId === it.productId || it2.productName === it.productName);
            const deliveredInInv = invItem ? invItem.quantity : 0;
            const newDelivered = Math.max(0, it.quantityDelivered - deliveredInInv);
            const newRemaining = Math.max(0, it.quantityOrdered - newDelivered);
            return {
              ...it,
              quantityDelivered: newDelivered,
              quantityRemaining: newRemaining,
            };
          });
          const someDelivered = revertedItems.some(it => it.quantityDelivered > 0);
          const allDelivered = revertedItems.every(it => it.quantityRemaining === 0);
          const newStatus: OrderStatus = allDelivered ? 'delivered' : someDelivered ? 'partially_delivered' : 'pending';
          const newDeliveredTotal = Math.max(0, (order.deliveredTotalAmount || 0) - inv.total);

          const updatedOrder: WorkOrder = {
            ...order,
            items: revertedItems,
            status: newStatus,
            deliveredTotalAmount: newDeliveredTotal,
            updatedAt: new Date().toISOString(),
          };
          setOrders(prev => prev.map(o => o.id === order.id ? updatedOrder : o));
          setDoc(getStoreDocRef(db, 'orders', order.id, SHARED_STORE_ID), updatedOrder, { merge: true })
            .catch(err => console.warn('Offline Sync:', err));
        }
      }

      logAction('delete', 'فاتورة', `حذف فاتورة: ${inv ? inv.invoiceNumber : id} (${inv ? inv.merchantName : ''})`);
      triggerSuccessFeedback();
    } catch (err) {
      triggerErrorFeedback();
      console.warn("Delete invoice warning:", err);
    }
  };

  // --- PAYMENTS CRUD ---
  const savePayment = async (data: Omit<Payment, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => {
    try {
      const now = new Date().toISOString();
      const id = data.id || `pay_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const monthKey = data.monthKey || getMonthKeyFromDate(data.date);
      const existingPayment = data.id ? payments.find(item => item.id === data.id) : undefined;
      const cleanDeviceUser = (currentUserName || '').trim();
      const activeSession = getActiveTenantSession();
      const activeOperatorName =
        (cleanDeviceUser && cleanDeviceUser !== 'مستخدم غير معروف' ? cleanDeviceUser : '') ||
        (activeSession.isTenant && activeSession.tenantName ? activeSession.tenantName.trim() : '') ||
        (currentUser?.displayName ? currentUser.displayName.trim() : '');
      const resolvedCreatedBy =
        data.createdBy?.trim() ||
        existingPayment?.createdBy?.trim() ||
        activeOperatorName;

      const record: Payment = {
        id,
        merchantId: data.merchantId,
        merchantName: data.merchantName,
        amount: Number(data.amount) || 0,
        date: data.date,
        monthKey,
        paymentMethod: data.paymentMethod || 'كاش',
        notes: data.notes || '',
        invoiceId: data.invoiceId || '',
        receiptNumber: data.receiptNumber || `سند-${Date.now().toString().slice(-4)}`,
        excludeFromStats: data.excludeFromStats !== undefined ? Boolean(data.excludeFromStats) : false,
        ...(data.isDiscount ? { isDiscount: true } : {}),
        ...(resolvedCreatedBy ? { createdBy: resolvedCreatedBy } : {}),
        createdAt: (data as any).createdAt || now,
        updatedAt: now,
      };

      setPayments(prev => {
        const idx = prev.findIndex(item => item.id === id);
        if (idx >= 0) {
          const updated = [...prev];
          updated[idx] = record;
          return updated;
        }
        return [record, ...prev];
      });

      setDoc(getStoreDocRef(db, 'payments', id, SHARED_STORE_ID), record, { merge: true })
        .catch(err => console.warn('Offline Sync:', err));

      const isEdit = Boolean(data.id);
      logAction(
        isEdit ? 'edit' : 'add', 
        record.isDiscount ? 'خصم مسموح به' : 'دفعة', 
        record.isDiscount
          ? `${isEdit ? 'تعديل خصم مسموح به' : 'تسجيل خصم مسموح به'}: ${record.amount} ${currency} للتاجر ${record.merchantName} (${record.receiptNumber})`
          : `${isEdit ? 'تعديل دفعة' : 'تسجيل دفعة جديدة'}: ${record.amount} ${currency} من التاجر ${record.merchantName} (${record.receiptNumber})`
      );

      triggerSuccessFeedback();
      return id;
    } catch (err) {
      triggerErrorFeedback();
      console.warn("Save payment warning:", err);
      return data.id || '';
    }
  };

  const removePayment = async (id: string) => {
    try {
      const payToDelete = payments.find(p => p.id === id);
      setPayments(prev => prev.filter(p => p.id !== id));
      const deletedBy = getActiveOperatorName();
      setDoc(getStoreDocRef(db, 'payments', id, SHARED_STORE_ID), {
        isDeleted: true,
        deletedAt: new Date().toISOString(),
        ...(deletedBy ? { deletedBy } : {})
      }, { merge: true }).catch(err => console.warn('Offline Sync:', err));

      logAction('delete', 'دفعة', `حذف دفعة بقيمة: ${payToDelete ? payToDelete.amount : id} ${currency} للتاجر ${payToDelete ? payToDelete.merchantName : ''}`);
      triggerSuccessFeedback();
    } catch (err) {
      triggerErrorFeedback();
      console.warn("Delete payment warning:", err);
    }
  };

  // --- EXPENSES & CASH WITHDRAWALS CRUD ---
  const saveExpense = async (data: Omit<Expense, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => {
    try {
      const now = new Date().toISOString();
      const id = data.id || `exp_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const monthKey = data.monthKey || getMonthKeyFromDate(data.date);
      const isEdit = Boolean(data.id);
      const existingExpense = data.id ? expenses.find(item => item.id === data.id) : undefined;
      const cleanDeviceUser = (currentUserName || '').trim();
      const activeSession = getActiveTenantSession();
      const activeOperatorName =
        (cleanDeviceUser && cleanDeviceUser !== 'مستخدم غير معروف' ? cleanDeviceUser : '') ||
        (activeSession.isTenant && activeSession.tenantName ? activeSession.tenantName.trim() : '') ||
        (currentUser?.displayName ? currentUser.displayName.trim() : '');
      const resolvedCreatedBy =
        data.createdBy?.trim() ||
        existingExpense?.createdBy?.trim() ||
        activeOperatorName;

      const record: Expense = {
        id,
        title: data.title.trim(),
        category: data.category,
        amount: Number(data.amount) || 0,
        date: data.date,
        monthKey,
        paymentMethod: data.paymentMethod || 'كاش',
        notes: data.notes ? data.notes.trim() : '',
        ...(resolvedCreatedBy ? { createdBy: resolvedCreatedBy } : {}),
        createdAt: (data as any).createdAt || now,
        updatedAt: now,
      };

      setExpenses(prev => {
        const idx = prev.findIndex(item => item.id === id);
        if (idx >= 0) {
          const updated = [...prev];
          updated[idx] = record;
          return updated;
        }
        return [record, ...prev];
      });

      setDoc(getStoreDocRef(db, 'expenses', id, SHARED_STORE_ID), record, { merge: true })
        .catch(err => console.warn('Offline Sync:', err));

      logAction(
        isEdit ? 'edit' : 'add', 
        'مصروفات', 
        `${isEdit ? 'تعديل بند مصروف' : 'تسجيل مصروف جديد'}: ${record.title} (${record.amount} ${currency} - ${record.category})`
      );

      triggerSuccessFeedback();
      return id;
    } catch (err) {
      triggerErrorFeedback();
      console.warn("Save expense warning:", err);
      return data.id || '';
    }
  };

  const removeExpense = async (id: string) => {
    try {
      const expToDelete = expenses.find(e => e.id === id);
      setExpenses(prev => prev.filter(e => e.id !== id));
      const deletedBy = getActiveOperatorName();
      setDoc(getStoreDocRef(db, 'expenses', id, SHARED_STORE_ID), {
        isDeleted: true,
        deletedAt: new Date().toISOString(),
        ...(deletedBy ? { deletedBy } : {})
      }, { merge: true }).catch(err => console.warn('Offline Sync:', err));

      logAction('delete', 'مصروفات', `حذف مصروف: ${expToDelete ? expToDelete.title : id} (${expToDelete ? expToDelete.amount : ''} ${currency})`);
      triggerSuccessFeedback();
    } catch (err) {
      triggerErrorFeedback();
      console.warn("Delete expense warning:", err);
    }
  };

  // --- WORK ORDERS CRUD & DELIVERY ---
  const saveWorkOrder = async (data: Omit<WorkOrder, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Promise<WorkOrder> => {
    try {
      const now = new Date().toISOString();
      const id = data.id || `ord_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const monthKey = data.monthKey || getMonthKeyFromDate(data.date);
      const existingOrder = data.id ? orders.find(item => item.id === data.id) : undefined;
      const cleanDeviceUser = (currentUserName || '').trim();
      const activeSession = getActiveTenantSession();
      const activeOperatorName =
        (cleanDeviceUser && cleanDeviceUser !== 'مستخدم غير معروف' ? cleanDeviceUser : '') ||
        (activeSession.isTenant && activeSession.tenantName ? activeSession.tenantName.trim() : '') ||
        (currentUser?.displayName ? currentUser.displayName.trim() : '');
      const resolvedCreatedBy =
        data.createdBy?.trim() ||
        existingOrder?.createdBy?.trim() ||
        activeOperatorName;

      const sanitizedItems: OrderItem[] = (data.items || []).map(it => ({
        id: it.id || `ord_it_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        productId: it.productId || '',
        productName: it.productName || '',
        unitPrice: Number(it.unitPrice) || 0,
        quantityOrdered: Number(it.quantityOrdered) || 0,
        quantityDelivered: Number(it.quantityDelivered) || 0,
        quantityRemaining: Number(it.quantityRemaining) || 0,
        unit: it.unit || '',
      }));

      const record: WorkOrder = {
        id,
        orderNumber: data.orderNumber || `طلب-${Date.now().toString().slice(-4)}`,
        merchantId: data.merchantId || '',
        merchantName: data.merchantName || '',
        date: data.date,
        monthKey,
        items: sanitizedItems,
        status: data.status || 'pending',
        totalEstimatedAmount: Number(data.totalEstimatedAmount) || 0,
        deliveredTotalAmount: Number(data.deliveredTotalAmount) || 0,
        notes: data.notes || '',
        ...(resolvedCreatedBy ? { createdBy: resolvedCreatedBy } : {}),
        createdAt: (data as any).createdAt || now,
        updatedAt: now,
      };

      setOrders(prev => {
        const idx = prev.findIndex(item => item.id === id);
        if (idx >= 0) {
          const updated = [...prev];
          updated[idx] = record;
          return updated;
        }
        return [record, ...prev];
      });

      setDoc(getStoreDocRef(db, 'orders', id, SHARED_STORE_ID), record, { merge: true })
        .catch(err => console.warn('Offline Sync:', err));

      // Save merchant-specific last selling prices without modifying product base prices
      recordMerchantPrices(record.merchantId, record.items, 'order', now);

      const isEdit = Boolean(data.id);
      logAction(
        isEdit ? 'edit' : 'add', 
        'طلب شغل', 
        `${isEdit ? 'تعديل طلب شغل' : 'إنشاء طلب شغل جديد'}: ${record.orderNumber} للتاجر ${record.merchantName} (إجمالي: ${record.totalEstimatedAmount} ${currency})`
      );

      triggerSuccessFeedback();
      return record;
    } catch (err) {
      triggerErrorFeedback();
      console.warn("Save order warning:", err);
      throw err;
    }
  };

  const removeWorkOrder = async (id: string) => {
    try {
      const orderToDelete = orders.find(o => o.id === id);
      setOrders(prev => prev.filter(o => o.id !== id));
      const deletedBy = getActiveOperatorName();
      setDoc(getStoreDocRef(db, 'orders', id, SHARED_STORE_ID), {
        isDeleted: true,
        deletedAt: new Date().toISOString(),
        ...(deletedBy ? { deletedBy } : {})
      }, { merge: true }).catch(err => console.warn('Offline Sync:', err));

      logAction('delete', 'طلب شغل', `حذف طلب الشغل: ${orderToDelete ? orderToDelete.orderNumber : id} (${orderToDelete ? orderToDelete.merchantName : ''})`);
      triggerSuccessFeedback();
    } catch (err) {
      triggerErrorFeedback();
      console.warn("Delete order warning:", err);
    }
  };

  const deliverWorkOrder = async (
    orderId: string,
    deliveryItems: { itemId: string; quantityToDeliver: number }[],
    paymentType: 'debt' | 'paid_full' | 'paid_partial',
    paidAmountInput?: number,
    notes?: string,
    fallbackOrder?: WorkOrder,
    discountInput?: number
  ): Promise<{ invoiceId: string; newStatus: OrderStatus; invoice?: Invoice }> => {
    try {
      const order = fallbackOrder || orders.find(o => o.id === orderId);
      if (!order) {
        console.warn('Order not found for delivery');
        return { invoiceId: '', newStatus: 'pending' as OrderStatus };
      }

      const now = new Date().toISOString();
      const invoiceItems: InvoiceItem[] = [];
      let subTotal = 0;

      // Clone items and update delivered & remaining quantities
      const updatedItems: OrderItem[] = order.items.map(item => {
        const delivery = deliveryItems.find(d => d.itemId === item.id);
        const qtyNow = delivery ? Math.min(Math.max(0, delivery.quantityToDeliver), item.quantityRemaining) : 0;
        
        if (qtyNow > 0) {
          const lineTotal = qtyNow * item.unitPrice;
          subTotal += lineTotal;
          invoiceItems.push({
            id: `inv_it_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
            productId: item.productId || '',
            productName: item.productName,
            quantity: qtyNow,
            unitPrice: item.unitPrice,
            total: lineTotal,
          });
        }

        const newDelivered = item.quantityDelivered + qtyNow;
        const newRemaining = Math.max(0, item.quantityOrdered - newDelivered);

        return {
          ...item,
          productId: item.productId || '',
          unit: item.unit || '',
          quantityDelivered: newDelivered,
          quantityRemaining: newRemaining,
        };
      });

      if (invoiceItems.length === 0) {
        console.warn('No items to deliver');
        return { invoiceId: '', newStatus: order.status };
      }

      // Compute safe discount and net total
      const discountAmount = Math.max(0, Math.min(subTotal, Number(discountInput) || 0));
      const finalTotal = subTotal - discountAmount;

      // Calculate new status
      const hasRemaining = updatedItems.some(it => it.quantityRemaining > 0);
      const newStatus: OrderStatus = hasRemaining ? 'partially_delivered' : 'delivered';
      const newDeliveredTotal = (order.deliveredTotalAmount || 0) + finalTotal;

      // Update order record
      const updatedOrder: WorkOrder = {
        ...order,
        items: updatedItems,
        status: newStatus,
        deliveredTotalAmount: newDeliveredTotal,
        updatedAt: now,
      };

      // Determine invoice payment amounts based on finalTotal
      let paidAmount = 0;
      if (paymentType === 'paid_full') {
        paidAmount = finalTotal;
      } else if (paymentType === 'paid_partial') {
        paidAmount = Math.max(0, Math.min(Number(paidAmountInput) || 0, finalTotal));
      }
      const remainingDebt = Math.max(0, finalTotal - paidAmount);

      const baseNote = notes
        ? `تسليم من طلب الشغل #${order.orderNumber}: ${notes}`
        : `تسليم من طلب الشغل #${order.orderNumber} (${newStatus === 'delivered' ? 'تسليم كامل' : 'تسليم جزئي'})`;
      const finalNotes = discountAmount > 0
        ? `${baseNote} (شامل خصم تسليم بقيمة ${discountAmount} ${currency})`
        : baseNote;

      // Automatically record sales invoice for this delivery batch
      const invData: Omit<Invoice, 'id' | 'createdAt' | 'updatedAt'> = {
        invoiceNumber: generateInvoiceNumber(invoices.length),
        merchantId: order.merchantId || '',
        merchantName: order.merchantName || '',
        date: getTodayDateString(),
        monthKey: getMonthKeyFromDate(getTodayDateString()),
        items: invoiceItems,
        subtotal: subTotal,
        discountType: 'amount',
        discountValue: discountAmount,
        discount: discountAmount,
        total: finalTotal,
        paidAmount,
        remainingAmount: remainingDebt,
        notes: finalNotes,
        orderId: order.id || '',
      };

      const invoiceId = await saveInvoice(invData, true);

      // Save updated order locally
      setOrders(prev => prev.map(o => o.id === orderId ? updatedOrder : o));

      // Non-blocking Firestore write
      setDoc(getStoreDocRef(db, 'orders', orderId, SHARED_STORE_ID), updatedOrder, { merge: true })
        .catch(err => console.warn('Offline Sync:', err));

      const createdInvoice: Invoice = {
        ...invData,
        id: invoiceId,
        createdAt: now,
        updatedAt: now,
      };

      logAction(
        'edit', 
        'تسليم طلب', 
        `تسليم دفعة من طلب الشغل #${order.orderNumber} للتاجر ${order.merchantName} (${newStatus === 'delivered' ? 'تسليم مكتمل بالكامل' : 'تسليم جزئي'}) - فاتورة #${invData.invoiceNumber}`
      );

      triggerSuccessFeedback();
      return { invoiceId, newStatus, invoice: createdInvoice };
    } catch (err) {
      triggerErrorFeedback();
      console.warn("Deliver order warning:", err);
      throw err;
    }
  };

  const pendingOrdersCount = useMemo(() => {
    return orders.filter(o => o.status === 'pending' || o.status === 'partially_delivered').length;
  }, [orders]);

  // --- PERSONAL CONTACTS CRUD ---
  const savePersonalContact = async (data: Omit<PersonalContact, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => {
    try {
      const now = new Date().toISOString();
      const id = data.id || `pc_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const isEdit = Boolean(data.id && personalContacts.some(item => item.id === data.id));
      const record: PersonalContact = {
        id,
        name: data.name.trim(),
        phone: data.phone || '',
        relationship: data.relationship || '',
        notes: data.notes || '',
        createdAt: (data as any).createdAt || now,
        updatedAt: now,
      };

      setPersonalContacts(prev => {
        const idx = prev.findIndex(item => item.id === id);
        if (idx >= 0) {
          const updated = [...prev];
          updated[idx] = record;
          return updated;
        }
        return [record, ...prev];
      });

      setDoc(getStoreDocRef(db, 'personal_contacts', id, SHARED_STORE_ID), record, { merge: true })
        .catch(err => console.warn('Offline Sync:', err));

      logAction(
        isEdit ? 'edit' : 'add',
        'حساب شخصي',
        `${isEdit ? 'تعديل جهة اتصال شخصية' : 'إضافة جهة اتصال شخصية'}: ${record.name}`
      );

      triggerSuccessFeedback();
      return id;
    } catch (err) {
      triggerErrorFeedback();
      console.warn("Save personal contact warning:", err);
      return data.id || '';
    }
  };

  const removePersonalContact = async (id: string) => {
    try {
      const contactToDelete = personalContacts.find(c => c.id === id);
      setPersonalContacts(prev => prev.filter(c => c.id !== id));
      const deletedBy = getActiveOperatorName();
      setDoc(getStoreDocRef(db, 'personal_contacts', id, SHARED_STORE_ID), {
        isDeleted: true,
        deletedAt: new Date().toISOString(),
        ...(deletedBy ? { deletedBy } : {})
      }, { merge: true }).catch(err => console.warn('Offline Sync:', err));

      logAction(
        'delete',
        'حساب شخصي',
        `حذف جهة اتصال شخصية: ${contactToDelete ? contactToDelete.name : id}`
      );

      triggerSuccessFeedback();
    } catch (err) {
      triggerErrorFeedback();
      console.warn("Delete personal contact warning:", err);
    }
  };

  // --- PERSONAL TRANSACTIONS CRUD ---
  const savePersonalTransaction = async (data: Omit<PersonalTransaction, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => {
    try {
      const now = new Date().toISOString();
      const id = data.id || `pt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const monthKey = data.monthKey || getMonthKeyFromDate(data.date);
      const isEdit = Boolean(data.id && personalTransactions.some(item => item.id === data.id));
      const existingPt = data.id ? personalTransactions.find(item => item.id === data.id) : undefined;
      const cleanDeviceUser = (currentUserName || '').trim();
      const activeSession = getActiveTenantSession();
      const activeOperatorName =
        (cleanDeviceUser && cleanDeviceUser !== 'مستخدم غير معروف' ? cleanDeviceUser : '') ||
        (activeSession.isTenant && activeSession.tenantName ? activeSession.tenantName.trim() : '') ||
        (currentUser?.displayName ? currentUser.displayName.trim() : '');
      const resolvedCreatedBy =
        data.createdBy?.trim() ||
        existingPt?.createdBy?.trim() ||
        activeOperatorName;

      const record: PersonalTransaction = {
        id,
        contactId: data.contactId || '',
        contactName: data.contactName || '',
        type: data.type,
        amount: Number(data.amount) || 0,
        date: data.date,
        monthKey,
        notes: data.notes || '',
        ...(resolvedCreatedBy ? { createdBy: resolvedCreatedBy } : {}),
        createdAt: (data as any).createdAt || now,
        updatedAt: now,
      };

      setPersonalTransactions(prev => {
        const idx = prev.findIndex(item => item.id === id);
        if (idx >= 0) {
          const updated = [...prev];
          updated[idx] = record;
          return updated;
        }
        return [record, ...prev];
      });

      setDoc(getStoreDocRef(db, 'personal_transactions', id, SHARED_STORE_ID), record, { merge: true })
        .catch(err => console.warn('Offline Sync:', err));

      logAction(
        isEdit ? 'edit' : 'add',
        'حساب شخصي',
        `${isEdit ? 'تعديل حركة' : 'تسجيل حركة'} بمبلغ ${record.amount} ${currency}${record.contactName ? ` (${record.contactName})` : ''}`
      );

      triggerSuccessFeedback();
      return id;
    } catch (err) {
      triggerErrorFeedback();
      console.warn("Save personal transaction warning:", err);
      return data.id || '';
    }
  };

  const removePersonalTransaction = async (id: string) => {
    try {
      const txToDelete = personalTransactions.find(tx => tx.id === id);
      setPersonalTransactions(prev => prev.filter(tx => tx.id !== id));
      const deletedBy = getActiveOperatorName();
      setDoc(getStoreDocRef(db, 'personal_transactions', id, SHARED_STORE_ID), {
        isDeleted: true,
        deletedAt: new Date().toISOString(),
        ...(deletedBy ? { deletedBy } : {})
      }, { merge: true }).catch(err => console.warn('Offline Sync:', err));

      logAction(
        'delete',
        'حساب شخصي',
        txToDelete ? `حذف حركة من الحساب الشخصي بمبلغ ${txToDelete.amount} ${currency}` : 'حذف حركة من الحساب الشخصي'
      );

      triggerSuccessFeedback();
    } catch (err) {
      triggerErrorFeedback();
      console.warn("Delete personal transaction warning:", err);
    }
  };

  // --- CALCULATIONS & STATS ---

  // Merchant balances across all time & for selected month
  const merchantBalances = useMemo(() => {
    const map: Record<string, MerchantBalance> = {};

    merchants.forEach(m => {
      map[m.id] = {
        merchantId: m.id,
        merchantName: m.name,
        totalInvoicedAllTime: 0,
        totalPaidAllTime: 0,
        currentDebt: 0,
        monthInvoiced: 0,
        monthPaid: 0,
        carriedDebt: 0,
      };
    });

    // Helper to find canonical merchant ID by ID or by name
    const findCanonicalId = (targetId?: string, targetName?: string): string => {
      if (targetId && merchants.some(m => m.id === targetId)) {
        return targetId;
      }
      if (targetName && targetName.trim()) {
        const foundByName = merchants.find(m => m.name.trim().toLowerCase() === targetName.trim().toLowerCase());
        if (foundByName) return foundByName.id;
      }
      if (targetId && targetId.trim()) {
        const foundByName = merchants.find(m => m.name.trim().toLowerCase() === targetId.trim().toLowerCase());
        if (foundByName) return foundByName.id;
      }
      return targetId || targetName || 'unknown_merchant';
    };

    invoices.forEach(inv => {
      const canonicalId = findCanonicalId(inv.merchantId, inv.merchantName);
      if (!map[canonicalId]) {
        map[canonicalId] = {
          merchantId: canonicalId,
          merchantName: inv.merchantName || 'تاجر غير محدد',
          totalInvoicedAllTime: 0,
          totalPaidAllTime: 0,
          currentDebt: 0,
          monthInvoiced: 0,
          monthPaid: 0,
          carriedDebt: 0,
        };
      }
      const b = map[canonicalId];
      b.totalInvoicedAllTime += (inv.total || 0);

      const invMonth = inv.monthKey || getMonthKeyFromDate(inv.date);
      if (invMonth === selectedMonth) {
        b.monthInvoiced += (inv.total || 0);
      } else if (invMonth < selectedMonth) {
        b.carriedDebt += (inv.total || 0);
      }
    });

    payments.forEach(pay => {
      const canonicalId = findCanonicalId(pay.merchantId, pay.merchantName);
      if (!map[canonicalId]) {
        map[canonicalId] = {
          merchantId: canonicalId,
          merchantName: pay.merchantName || 'تاجر غير محدد',
          totalInvoicedAllTime: 0,
          totalPaidAllTime: 0,
          currentDebt: 0,
          monthInvoiced: 0,
          monthPaid: 0,
          carriedDebt: 0,
        };
      }
      const b = map[canonicalId];
      b.totalPaidAllTime += (pay.amount || 0);

      const payMonth = pay.monthKey || getMonthKeyFromDate(pay.date);
      if (payMonth === selectedMonth) {
        b.monthPaid += (pay.amount || 0);
      } else if (payMonth < selectedMonth) {
        b.carriedDebt -= (pay.amount || 0);
      }
    });

    // Also include any delivered or debt work orders that don't have a duplicate invoice record in invoices
    orders.forEach(ord => {
      const hasInvoice = invoices.some(inv => inv.orderId === ord.id || (inv.notes && inv.notes.includes(ord.orderNumber)));
      if (!hasInvoice) {
        const orderDebt = ord.status === 'delivered'
          ? (ord.deliveredTotalAmount || ord.totalEstimatedAmount || 0)
          : (ord.deliveredTotalAmount || 0);

        if (orderDebt > 0) {
          const canonicalId = findCanonicalId(ord.merchantId, ord.merchantName);
          if (!map[canonicalId]) {
            map[canonicalId] = {
              merchantId: canonicalId,
              merchantName: ord.merchantName || 'تاجر غير محدد',
              totalInvoicedAllTime: 0,
              totalPaidAllTime: 0,
              currentDebt: 0,
              monthInvoiced: 0,
              monthPaid: 0,
              carriedDebt: 0,
            };
          }
          const b = map[canonicalId];
          b.totalInvoicedAllTime += orderDebt;

          const ordMonth = ord.monthKey || getMonthKeyFromDate(ord.date);
          if (ordMonth === selectedMonth) {
            b.monthInvoiced += orderDebt;
          } else if (ordMonth < selectedMonth) {
            b.carriedDebt += orderDebt;
          }
        }
      }
    });

    // Compute current total debts
    Object.values(map).forEach(b => {
      b.currentDebt = b.totalInvoicedAllTime - b.totalPaidAllTime;
    });

    return map;
  }, [merchants, invoices, payments, orders, selectedMonth]);

  // Overall totals across all time
  const totalAllTimeSales = useMemo(() => {
    const invTotal = invoices
      .filter(inv => !inv.excludeFromStats)
      .reduce((sum, inv) => sum + (inv.total || 0), 0);
    const unbilledOrders = orders
      .filter(ord => !invoices.some(inv => inv.orderId === ord.id || (inv.notes && inv.notes.includes(ord.orderNumber))))
      .reduce((sum, ord) => sum + (ord.status === 'delivered' ? (ord.deliveredTotalAmount || ord.totalEstimatedAmount || 0) : (ord.deliveredTotalAmount || 0)), 0);
    return invTotal + unbilledOrders;
  }, [invoices, orders]);

  const totalAllTimeCollections = useMemo(() => {
    return payments
      .filter(pay => !pay.excludeFromStats)
      .reduce((sum, pay) => sum + (pay.amount || 0), 0);
  }, [payments]);

  const totalAllTimeExpenses = useMemo(() => {
    return expenses
      .filter(exp => !exp.excludeFromStats)
      .reduce((sum, exp) => sum + (exp.amount || 0), 0);
  }, [expenses]);

  const totalAllTimeNetCollections = useMemo(() => {
    return totalAllTimeCollections - totalAllTimeExpenses;
  }, [totalAllTimeCollections, totalAllTimeExpenses]);

  const totalAllTimeDebt = useMemo(() => {
    return Object.values(merchantBalances).reduce((sum, b) => sum + Math.max(0, b.currentDebt), 0);
  }, [merchantBalances]);

  // Debtor merchants count (any merchant with currentDebt > 0 across the entire system)
  const debtorMerchantsCount = useMemo(() => {
    return Object.values(merchantBalances).filter(b => b.currentDebt > 0).length;
  }, [merchantBalances]);

  // Helper to compute total discount amount & count for a given monthKey
  const computeMonthDiscounts = useCallback((mKey: string) => {
    let total = 0;
    let count = 0;

    invoices.forEach(inv => {
      const invMonth = inv.monthKey || getMonthKeyFromDate(inv.date);
      if (invMonth !== mKey) return;
      const invAny = inv as Invoice & { discountAmount?: number };
      const invDiscount = Math.max(0, Number(inv.discount ?? invAny.discountAmount ?? 0) || 0);
      if (invDiscount > 0) {
        total += invDiscount;
        count += 1;
      }
    });

    payments.forEach(pay => {
      const payMonth = pay.monthKey || getMonthKeyFromDate(pay.date);
      if (payMonth !== mKey) return;
      const payAny = pay as Payment & {
        discount?: number;
        discountAmount?: number;
        type?: string;
        category?: string;
      };
      const isDiscountRecord = Boolean(
        pay.isDiscount || payAny.type === 'discount' || payAny.category === 'discount'
      );

      if (isDiscountRecord) {
        const amt = Math.max(0, Number(pay.amount || 0) || 0);
        if (amt > 0) {
          total += amt;
          count += 1;
        }
      } else {
        const subDiscount = Math.max(0, Number(payAny.discount ?? payAny.discountAmount ?? 0) || 0);
        if (subDiscount > 0) {
          const hasDedicatedDiscountRecord = payments.some(
            other =>
              other.id !== pay.id &&
              other.isDiscount &&
              other.merchantId === pay.merchantId &&
              other.date === pay.date &&
              Math.abs(Number(other.amount || 0) - subDiscount) < 0.001
          );
          if (!hasDedicatedDiscountRecord) {
            total += subDiscount;
            count += 1;
          }
        }
      }
    });

    return { discountsTotal: total, discountsCount: count };
  }, [invoices, payments]);

  // Current Month Summary with Zero Reset & Carried Balances & Expenses Deduction
  const currentMonthSummary = useMemo<MonthSummary>(() => {
    // 1. Invoices in selected month (for sales statistics)
    const monthInvs = invoices.filter(inv => {
      const m = inv.monthKey || getMonthKeyFromDate(inv.date);
      return m === selectedMonth && !inv.excludeFromStats;
    });
    const newSales = monthInvs.reduce((sum, inv) => sum + (inv.total || 0), 0);

    // 2. Payments in selected month (for collections statistics)
    const monthPays = payments.filter(pay => {
      const m = pay.monthKey || getMonthKeyFromDate(pay.date);
      return m === selectedMonth && !pay.excludeFromStats;
    });
    const newCollections = monthPays.reduce((sum, pay) => sum + (pay.amount || 0), 0);

    // 3. Expenses/Withdrawals in selected month
    const monthExps = expenses.filter(exp => {
      const m = exp.monthKey || getMonthKeyFromDate(exp.date);
      return m === selectedMonth && !exp.excludeFromStats;
    });
    const newExpenses = monthExps.reduce((sum, exp) => sum + (exp.amount || 0), 0);
    const netCollections = newCollections - newExpenses;

    // 4. Carried forward debt & ending debt unified with merchantBalances (sum of positive merchant balances only)
    const carriedForwardDebt = Object.values(merchantBalances).reduce(
      (sum, b) => sum + Math.max(0, b.carriedDebt),
      0
    );
    const netMonthMovement = newSales - newCollections;
    const endingDebt = Object.values(merchantBalances).reduce(
      (sum, b) => sum + Math.max(0, b.carriedDebt + b.monthInvoiced - b.monthPaid),
      0
    );

    const { discountsTotal, discountsCount } = computeMonthDiscounts(selectedMonth);

    return {
      monthKey: selectedMonth,
      monthName: formatMonthName(selectedMonth),
      newSales,
      newCollections,
      newExpenses,
      netCollections,
      netMonthMovement,
      carriedForwardDebt,
      endingDebt,
      discountsTotal,
      discountsCount,
      invoicesCount: monthInvs.length,
      paymentsCount: monthPays.length,
      expensesCount: monthExps.length,
    };
  }, [invoices, payments, expenses, merchantBalances, selectedMonth, computeMonthDiscounts]);

  // All Months Archive
  const allMonthsArchive = useMemo<MonthSummary[]>(() => {
    const monthSet = new Set<string>();
    invoices.forEach(inv => monthSet.add(inv.monthKey || getMonthKeyFromDate(inv.date)));
    payments.forEach(pay => monthSet.add(pay.monthKey || getMonthKeyFromDate(pay.date)));
    expenses.forEach(exp => monthSet.add(exp.monthKey || getMonthKeyFromDate(exp.date)));
    monthSet.add(getCurrentMonthKey());
    monthSet.add(selectedMonth);

    const sortedMonths = Array.from(monthSet).filter(Boolean).sort().reverse();

    const findCanonicalIdForArchive = (targetId?: string, targetName?: string): string => {
      if (targetId && merchants.some(m => m.id === targetId)) {
        return targetId;
      }
      if (targetName && targetName.trim()) {
        const foundByName = merchants.find(m => m.name.trim().toLowerCase() === targetName.trim().toLowerCase());
        if (foundByName) return foundByName.id;
      }
      if (targetId && targetId.trim()) {
        const foundByName = merchants.find(m => m.name.trim().toLowerCase() === targetId.trim().toLowerCase());
        if (foundByName) return foundByName.id;
      }
      return targetId || targetName || 'unknown_merchant';
    };

    const unbilledOrders = orders.filter(
      ord => !invoices.some(inv => inv.orderId === ord.id || (inv.notes && inv.notes.includes(ord.orderNumber)))
    );

    return sortedMonths.map(mKey => {
      const mInvs = invoices.filter(inv => (inv.monthKey || getMonthKeyFromDate(inv.date)) === mKey && !inv.excludeFromStats);
      const mPays = payments.filter(pay => (pay.monthKey || getMonthKeyFromDate(pay.date)) === mKey && !pay.excludeFromStats);
      const mExps = expenses.filter(exp => (exp.monthKey || getMonthKeyFromDate(exp.date)) === mKey && !exp.excludeFromStats);
      
      const sales = mInvs.reduce((s, i) => s + (i.total || 0), 0);
      const collections = mPays.reduce((s, p) => s + (p.amount || 0), 0);
      const exps = mExps.reduce((s, e) => s + (e.amount || 0), 0);

      // Prior & ending positive merchant debts using exact same rules as merchantBalances
      const priorByMerchant: Record<string, number> = {};
      const throughByMerchant: Record<string, number> = {};

      invoices.forEach(inv => {
        const m = inv.monthKey || getMonthKeyFromDate(inv.date);
        const cid = findCanonicalIdForArchive(inv.merchantId, inv.merchantName);
        if (m < mKey) priorByMerchant[cid] = (priorByMerchant[cid] || 0) + (inv.total || 0);
        if (m <= mKey) throughByMerchant[cid] = (throughByMerchant[cid] || 0) + (inv.total || 0);
      });

      payments.forEach(pay => {
        const m = pay.monthKey || getMonthKeyFromDate(pay.date);
        const cid = findCanonicalIdForArchive(pay.merchantId, pay.merchantName);
        if (m < mKey) priorByMerchant[cid] = (priorByMerchant[cid] || 0) - (pay.amount || 0);
        if (m <= mKey) throughByMerchant[cid] = (throughByMerchant[cid] || 0) - (pay.amount || 0);
      });

      unbilledOrders.forEach(ord => {
        const orderDebt = ord.status === 'delivered'
          ? (ord.deliveredTotalAmount || ord.totalEstimatedAmount || 0)
          : (ord.deliveredTotalAmount || 0);
        if (orderDebt <= 0) return;
        const m = ord.monthKey || getMonthKeyFromDate(ord.date);
        const cid = findCanonicalIdForArchive(ord.merchantId, ord.merchantName);
        if (m < mKey) priorByMerchant[cid] = (priorByMerchant[cid] || 0) + orderDebt;
        if (m <= mKey) throughByMerchant[cid] = (throughByMerchant[cid] || 0) + orderDebt;
      });

      const carried = Object.values(priorByMerchant).reduce((sum, bal) => sum + Math.max(0, bal), 0);
      const ending = Object.values(throughByMerchant).reduce((sum, bal) => sum + Math.max(0, bal), 0);
      const { discountsTotal, discountsCount } = computeMonthDiscounts(mKey);

      return {
        monthKey: mKey,
        monthName: formatMonthName(mKey),
        newSales: sales,
        newCollections: collections,
        newExpenses: exps,
        netCollections: collections - exps,
        netMonthMovement: sales - collections,
        carriedForwardDebt: carried,
        endingDebt: ending,
        discountsTotal,
        discountsCount,
        invoicesCount: mInvs.length,
        paymentsCount: mPays.length,
        expensesCount: mExps.length,
      };
    });
  }, [merchants, invoices, payments, orders, expenses, selectedMonth, computeMonthDiscounts]);

  // Personal finance statistics
  const personalStats = useMemo(() => {
    let totalWithdrawals = 0;
    let totalDeposits = 0;

    personalTransactions.forEach(tx => {
      const amt = Number(tx.amount) || 0;
      const isWithdrawal = tx.type === 'withdrawal' || (tx.type as string) === 'loan_given' || (tx.type as string) === 'loan_taken' || (tx.type as string) === 'personal_expense';
      if (isWithdrawal) {
        totalWithdrawals += amt;
      } else {
        totalDeposits += amt;
      }
    });

    return {
      totalWithdrawals,
      totalDeposits,
      netBalance: totalWithdrawals - totalDeposits,
    };
  }, [personalTransactions]);

  // Backup JSON
  const exportDataJSON = useCallback(() => {
    const data = {
      version: '1.2',
      exportedAt: new Date().toISOString(),
      merchants,
      products,
      invoices,
      payments,
      expenses,
      orders,
      personalContacts,
      personalTransactions,
      currency,
    };
    return JSON.stringify(data, null, 2);
  }, [merchants, products, invoices, payments, expenses, orders, personalContacts, personalTransactions, currency]);

  const importDataJSON = useCallback(async (jsonStr: string): Promise<boolean> => {
    try {
      const parsed = JSON.parse(jsonStr);
      if (parsed.merchants) setMerchants(parsed.merchants);
      if (parsed.products) setProducts(parsed.products);
      if (parsed.invoices) setInvoices(parsed.invoices);
      if (parsed.payments) setPayments(parsed.payments);
      if (parsed.expenses) setExpenses(parsed.expenses);
      if (parsed.orders) setOrders(parsed.orders);
      if (parsed.personalContacts) setPersonalContacts(parsed.personalContacts);
      if (parsed.personalTransactions) setPersonalTransactions(parsed.personalTransactions);
      if (parsed.currency) setCurrency(parsed.currency);

      for (const m of parsed.merchants || []) {
        if (m.id !== 'm_1' && m.id !== 'm_2' && m.id !== 'm_3') {
          await setDoc(getStoreDocRef(db, 'merchants', m.id, SHARED_STORE_ID), m, { merge: true });
        }
      }
      for (const p of parsed.products || []) {
        if (p.id !== 'prod_1' && p.id !== 'prod_2') {
          await setDoc(getStoreDocRef(db, 'products', p.id, SHARED_STORE_ID), p, { merge: true });
        }
      }
      for (const inv of parsed.invoices || []) {
        await setDoc(getStoreDocRef(db, 'invoices', inv.id, SHARED_STORE_ID), inv, { merge: true });
      }
      for (const pay of parsed.payments || []) {
        await setDoc(getStoreDocRef(db, 'payments', pay.id, SHARED_STORE_ID), pay, { merge: true });
      }
      for (const exp of parsed.expenses || []) {
        await setDoc(getStoreDocRef(db, 'expenses', exp.id, SHARED_STORE_ID), exp, { merge: true });
      }
      for (const ord of parsed.orders || []) {
        await setDoc(getStoreDocRef(db, 'orders', ord.id, SHARED_STORE_ID), ord, { merge: true });
      }
      for (const c of parsed.personalContacts || []) {
        await setDoc(getStoreDocRef(db, 'personal_contacts', c.id, SHARED_STORE_ID), c, { merge: true });
      }
      for (const tx of parsed.personalTransactions || []) {
        await setDoc(getStoreDocRef(db, 'personal_transactions', tx.id, SHARED_STORE_ID), tx, { merge: true });
      }
      return true;
    } catch (e) {
      console.error("Failed to import JSON:", e);
      return false;
    }
  }, [currentUser]);

  // --- RECYCLE BIN / SOFT DELETE CRUD ---
  const fetchTrashItems = useCallback(async (): Promise<TrashItem[]> => {
    const subcollections: { coll: TrashCollectionType; label: string }[] = [
      { coll: 'invoices', label: 'فاتورة بيع' },
      { coll: 'payments', label: 'سند دفع' },
      { coll: 'orders', label: 'طلب شغل' },
      { coll: 'expenses', label: 'مصروف / سحب' },
      { coll: 'merchants', label: 'تاجر' },
      { coll: 'products', label: 'صنف / منتج' },
      { coll: 'personal_contacts', label: 'جهة اتصال شخصية' },
      { coll: 'personal_transactions', label: 'حركة شخصية' },
    ];

    const trashList: TrashItem[] = [];

    await Promise.all(
      subcollections.map(async ({ coll, label }) => {
        try {
          const colRef = getStoreCollectionRef(db, coll, SHARED_STORE_ID);
          const snap = await getDocs(colRef);
          snap.forEach(docSnap => {
            const data = docSnap.data();
            if (data.isDeleted) {
              let title = '';
              let subtitle = '';
              let amount: number | undefined;
              let date = data.date;

              if (coll === 'invoices') {
                title = data.invoiceNumber || `فاتورة #${docSnap.id.slice(-4)}`;
                subtitle = data.merchantName ? `التاجر: ${data.merchantName}` : 'فاتورة نقدية';
                amount = data.total;
              } else if (coll === 'payments') {
                title = data.receiptNumber || `سند قبض #${docSnap.id.slice(-4)}`;
                subtitle = data.merchantName ? `من: ${data.merchantName}` : 'دفعة نقدية';
                amount = data.amount;
              } else if (coll === 'orders') {
                title = data.orderNumber || `طلب #${docSnap.id.slice(-4)}`;
                subtitle = data.merchantName ? `للتاجر: ${data.merchantName}` : 'طلب بدون تاجر';
                amount = data.totalEstimatedAmount;
              } else if (coll === 'expenses') {
                title = data.title || 'مصروف';
                subtitle = data.category || 'عام';
                amount = data.amount;
              } else if (coll === 'merchants') {
                title = data.name || 'تاجر';
                subtitle = data.phone || data.address || '';
              } else if (coll === 'products') {
                title = data.name || 'منتج';
                subtitle = `${data.price || 0} ج.م / ${data.unit || 'قطعة'}`;
                amount = data.price;
              } else if (coll === 'personal_contacts') {
                title = data.name || 'جهة اتصال';
                subtitle = data.phone || data.relationship || '';
              } else if (coll === 'personal_transactions') {
                title = data.contactName || 'حركة شخصية';
                subtitle = data.type === 'withdrawal' ? 'سحب فلوس' : 'إضافة فلوس';
                amount = data.amount;
              }

              trashList.push({
                id: docSnap.id,
                collectionName: coll,
                typeLabel: label,
                title,
                subtitle,
                amount,
                date,
                deletedAt: data.deletedAt || data.updatedAt || '',
                deletedBy: typeof data.deletedBy === 'string' && data.deletedBy.trim() ? data.deletedBy.trim() : undefined,
                createdBy:
                  (typeof data.createdBy === 'string' && data.createdBy.trim()) ||
                  (typeof data.userName === 'string' && data.userName.trim()) ||
                  (typeof data.operatorName === 'string' && data.operatorName.trim()) ||
                  undefined,
                rawData: data
              });
            }
          });
        } catch (e) {
          console.warn(`Error fetching trash items for ${coll}:`, e);
        }
      })
    );

    // Sort descending by deletedAt
    trashList.sort((a, b) => (b.deletedAt || '').localeCompare(a.deletedAt || ''));
    return trashList;
  }, []);

  const restoreItem = useCallback(async (collectionName: TrashCollectionType | string, id: string) => {
    try {
      await setDoc(getStoreDocRef(db, collectionName, id, SHARED_STORE_ID), {
        isDeleted: false,
        restoredAt: new Date().toISOString()
      }, { merge: true });
      showToast('تمت استعادة العنصر بنجاح');
    } catch (err) {
      console.warn("Restore item error:", err);
      showToast('تمت استعادة العنصر محلياً (سيتم التزامن عند عودة الإنترنت) 📴');
    }
  }, [showToast]);

  const permanentDelete = useCallback(async (collectionName: TrashCollectionType | string, id: string) => {
    try {
      await deleteDoc(getStoreDocRef(db, collectionName, id, SHARED_STORE_ID));
      showToast('تم حذف العنصر نهائياً بنجاح');
    } catch (err) {
      console.warn("Permanent delete error:", err);
      showToast('تم حذف العنصر محلياً (سيتم التزامن عند عودة الإنترنت) 📴');
    }
  }, [showToast]);

  const emptyTrash = useCallback(async (itemsToDelete: { collectionName: TrashCollectionType | string; id: string }[]) => {
    if (itemsToDelete.length === 0) return;
    try {
      const BATCH_LIMIT = 450;
      for (let i = 0; i < itemsToDelete.length; i += BATCH_LIMIT) {
        const chunk = itemsToDelete.slice(i, i + BATCH_LIMIT);
        const batch = writeBatch(db);
        for (const item of chunk) {
          batch.delete(getStoreDocRef(db, item.collectionName, item.id, SHARED_STORE_ID));
        }
        await batch.commit();
      }
      logAction('delete', 'سلة المحذوفات', `إفراغ سلة المحذوفات نهائياً (${itemsToDelete.length} عنصر)`);
      triggerSuccessFeedback();
      showToast('تم إفراغ سلة المحذوفات بنجاح');
    } catch (err) {
      console.warn("Empty trash error:", err);
      triggerErrorFeedback();
      showToast('تعذر إفراغ سلة المحذوفات، يرجى التحقق من الاتصال والمحاولة مرة أخرى');
      throw err;
    }
  }, [logAction, triggerSuccessFeedback, triggerErrorFeedback, showToast]);

  return (
    <AppContext.Provider value={{
      currentUser,
      authLoading,
      cloudConnected,
      activeTab,
      setActiveTab,
      selectedMonth,
      setSelectedMonth,
      currency,
      setCurrency,
      storeName,
      setStoreName,
      isDarkMode,
      toggleDarkMode,
      isPrivacyMode,
      togglePrivacyMode,
      merchants,
      products,
      merchantPrices,
      getMerchantLastPrice,
      invoices,
      payments,
      expenses,
      orders,
      pendingOrdersCount,
      personalContacts,
      personalTransactions,
      currentMonthSummary,
      allMonthsArchive,
      merchantBalances,
      totalAllTimeDebt,
      totalAllTimeSales,
      totalAllTimeCollections,
      totalAllTimeExpenses,
      totalAllTimeNetCollections,
      debtorMerchantsCount,
      personalStats,
      loginWithGoogle,
      loginWithGoogleRedirect,
      loginAnonymously,
      logoutUser,
      saveMerchant,
      removeMerchant,
      saveProduct,
      removeProduct,
      saveInvoice,
      removeInvoice,
      savePayment,
      removePayment,
      saveExpense,
      removeExpense,
      saveWorkOrder,
      removeWorkOrder,
      deliverWorkOrder,
      savePersonalContact,
      removePersonalContact,
      savePersonalTransaction,
      removePersonalTransaction,
      triggerSuccessFeedback,
      triggerErrorFeedback,
      toastMessage,
      showToast,
      exportDataJSON,
      importDataJSON,
      refreshFromCloud,
      isLocked,
      unlockSystem,
      lockSystem,
      systemPin,
      updateSystemPin,
      isPinEnabled,
      togglePinEnabled,
      fetchTrashItems,
      restoreItem,
      permanentDelete,
      emptyTrash,
      currentUserName,
      updateCurrentUserName,
      updateDeviceName,
      systemLogs,
      logAction,
      installPrompt,
      promptInstall,
    }}>
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used within an AppProvider');
  return context;
};

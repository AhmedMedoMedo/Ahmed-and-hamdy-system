import { useState, useEffect, useCallback } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

type InstallListener = () => void;

let deferredPromptStore: BeforeInstallPromptEvent | null = null;
let installedStore = false;
let captureInitialized = false;
const listeners = new Set<InstallListener>();

function checkIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function notifyListeners(): void {
  listeners.forEach((listener) => listener());
}

/**
 * Registers global beforeinstallprompt & appinstalled listeners once at app boot
 * so the install event is never missed while the user is on LoginView before Header mounts.
 */
export function initPWAInstallCapture(): void {
  if (captureInitialized || typeof window === 'undefined') return;
  captureInitialized = true;
  installedStore = checkIsStandalone();

  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    deferredPromptStore = e as BeforeInstallPromptEvent;
    notifyListeners();
  });

  window.addEventListener('appinstalled', () => {
    installedStore = true;
    deferredPromptStore = null;
    notifyListeners();
  });

  try {
    const mq = window.matchMedia('(display-mode: standalone)');
    const onChange = () => {
      installedStore = checkIsStandalone();
      if (installedStore) {
        deferredPromptStore = null;
      }
      notifyListeners();
    };
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
    }
  } catch {
    // Ignore older browsers without MediaQueryList.addEventListener
  }
}

// Initialize immediately on module evaluation
initPWAInstallCapture();

export function usePWAInstall() {
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => deferredPromptStore
  );
  const [isInstalled, setIsInstalled] = useState<boolean>(() =>
    installedStore || checkIsStandalone()
  );

  const [isIOS] = useState(() => {
    if (typeof navigator === 'undefined') return false;
    return /iPad|iPhone|iPod/.test(navigator.userAgent) && !(window as unknown as { MSStream?: unknown }).MSStream;
  });

  useEffect(() => {
    initPWAInstallCapture();

    const sync = () => {
      setInstallPrompt(deferredPromptStore);
      setIsInstalled(installedStore || checkIsStandalone());
    };

    listeners.add(sync);
    sync();

    return () => {
      listeners.delete(sync);
    };
  }, []);

  const promptInstall = useCallback(async () => {
    const activePrompt = deferredPromptStore || installPrompt;
    if (!activePrompt) return false;
    try {
      await activePrompt.prompt();
      const { outcome } = await activePrompt.userChoice;
      if (outcome === 'accepted') {
        installedStore = true;
        deferredPromptStore = null;
        notifyListeners();
        return true;
      }
    } catch {
      // Prompt may already have been consumed
    }
    return false;
  }, [installPrompt]);

  return {
    installPrompt,
    isInstalled,
    isIOS,
    promptInstall,
  };
}

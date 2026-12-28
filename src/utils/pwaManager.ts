import { registerSW } from 'virtual:pwa-register';
import type { AuthRole, TenantData } from '../context/AuthContext';
import type { PWAIconSet } from './iconProcessor';

const MAIN_APP_ID = 'ahmed-and-hamdy';
const MAIN_APP_NAME = 'Ahmed And Hamdy';

let activeManifestBlobUrl: string | null = null;
let swInitialized = false;

export function getBaseHref(): string {
  if (typeof window === 'undefined') return './';
  return new URL('.', document.baseURI || window.location.href).href;
}

export function getBaseScopePath(): string {
  if (typeof window === 'undefined') return '/';
  return new URL('.', document.baseURI || window.location.href).pathname;
}

export function resolveAssetUrl(path: string): string {
  if (!path) return path;
  if (path.startsWith('http://') || path.startsWith('https://') || path.startsWith('data:') || path.startsWith('blob:')) {
    return path;
  }
  const cleanPath = path.replace(/^\/+/, '');
  return new URL(cleanPath, getBaseHref()).href;
}

function stableShortHash(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

export function buildTenantSlug(tenant: Pick<TenantData, 'id' | 'pin' | 'name'> | null | undefined): string {
  if (!tenant) return MAIN_APP_ID;
  const rawId = (tenant.id || '').trim().toLowerCase();
  if (rawId) {
    const cleaned = rawId
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48);
    if (cleaned) return cleaned;
  }
  const fallbackSeed = `${tenant.name || ''}:${tenant.pin || ''}`;
  return `tenant-${stableShortHash(fallbackSeed)}`;
}

export function getUrlTenantSlug(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const tenantParam = params.get('tenant') || params.get('app');
    if (!tenantParam) return null;
    const cleaned = tenantParam.trim().toLowerCase();
    if (!cleaned || cleaned === MAIN_APP_ID) return null;
    return cleaned.replace(/[^a-z0-9_-]+/g, '-').slice(0, 48) || null;
  } catch {
    return null;
  }
}

export function getShortName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return 'Ahmed&Hamdy';
  const chars = Array.from(trimmed);
  if (chars.length <= 12) return trimmed;
  return chars.slice(0, 12).join('').trim();
}

export function ensureDefaultDarkModeForTenant(isTenant: boolean): void {
  if (typeof window === 'undefined' || !isTenant) return;
  try {
    const sessionRaw = localStorage.getItem('ah_saas_auth_session_v1');
    let tenantKey = 'account_app_theme';
    if (sessionRaw) {
      const parsed = JSON.parse(sessionRaw) as { role?: string; tenantData?: { pin?: string; id?: string } };
      if (parsed?.role === 'tenant' && parsed?.tenantData) {
        const tid = String(parsed.tenantData.pin || parsed.tenantData.id || '')
          .trim()
          .replace(/\//g, '_');
        if (tid) {
          tenantKey = `tenant_${tid}_account_app_theme`;
        }
      }
    }
    const saved = localStorage.getItem(tenantKey);
    if (saved === null) {
      document.documentElement.classList.add('dark');
    } else if (saved === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  } catch {
    document.documentElement.classList.add('dark');
  }
}

export interface ApplyManifestOptions {
  role: AuthRole;
  tenantData: TenantData | null;
  iconSet?: PWAIconSet | null;
}

export function isStaticHasaballahVariant(): boolean {
  return (
    import.meta.env.VITE_APP_VARIANT === 'hasaballah' ||
    (typeof document !== 'undefined' &&
      document.documentElement.getAttribute('data-pwa-variant') === 'hasaballah')
  );
}

export function applyDynamicManifest({ role, tenantData, iconSet }: ApplyManifestOptions): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  // For the dedicated static Hasaballah sub-app, preserve its static HTTP 200 manifest & PNG icons untouched
  if (isStaticHasaballahVariant()) {
    const title = tenantData?.name?.trim() || 'حسب الله - إدارة الحسابات';
    document.title = title;
    const appleTitleMeta = document.querySelector('meta[name="apple-mobile-web-app-title"]');
    if (appleTitleMeta) {
      appleTitleMeta.setAttribute('content', getShortName(tenantData?.name?.trim() || 'حسب الله'));
    }
    return;
  }

  const isTenant = role === 'tenant' && Boolean(tenantData);
  const appName = isTenant && tenantData?.name?.trim()
    ? tenantData.name.trim()
    : MAIN_APP_NAME;

  const shortName = isTenant && tenantData?.name?.trim()
    ? getShortName(tenantData.name)
    : 'Ahmed&Hamdy';

  const default192 = resolveAssetUrl('pwa-192x192.png');
  const defaultAppleTouch = resolveAssetUrl('apple-touch-icon.png');

  const resolvedIcon192 = iconSet?.icon192 || (isTenant && tenantData?.logoUrl ? resolveAssetUrl(tenantData.logoUrl) : default192);
  const resolvedAppleTouch = iconSet?.appleTouchIcon || (isTenant && tenantData?.logoUrl ? resolvedIcon192 : defaultAppleTouch);

  document.title = appName;

  const appleTitleMeta = document.querySelector('meta[name="apple-mobile-web-app-title"]');
  if (appleTitleMeta) {
    appleTitleMeta.setAttribute('content', shortName);
  }

  const themeColorMeta = document.querySelector('meta[name="theme-color"]');
  if (themeColorMeta) {
    themeColorMeta.setAttribute('content', '#0f172a');
  }

  const appleTouchLink = document.querySelector('link[rel="apple-touch-icon"]') as HTMLLinkElement | null;
  if (appleTouchLink) {
    appleTouchLink.href = resolvedAppleTouch;
    appleTouchLink.setAttribute('sizes', '180x180');
  }

  const faviconLink = document.querySelector('link[rel="icon"]') as HTMLLinkElement | null;
  if (faviconLink) {
    faviconLink.href = resolvedIcon192;
  }

  // Always keep <link rel="manifest"> pointing to the real static HTTP 200 manifest.json
  // instead of replacing it with a blob: URL (blob URLs break Android Chrome WebAPK minting).
  const existingLinks = Array.from(document.querySelectorAll('link[rel="manifest"]')) as HTMLLinkElement[];
  if (existingLinks.length > 1) {
    existingLinks.slice(1).forEach((dup) => dup.remove());
  }
  if (existingLinks[0] && existingLinks[0].getAttribute('href')?.startsWith('blob:')) {
    existingLinks[0].setAttribute('href', './manifest.json');
    if (activeManifestBlobUrl) {
      try {
        URL.revokeObjectURL(activeManifestBlobUrl);
      } catch {
        // Ignore revoke errors
      }
      activeManifestBlobUrl = null;
    }
  }
}

export function registerScopedServiceWorker(): void {
  if (swInitialized || typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }
  swInitialized = true;

  const expectedScopePath = getBaseScopePath();

  try {
    registerSW({
      immediate: true,
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return;
        // Verify registered scope stays scoped to this deployment path; never unregister sibling tenant scopes
        const regScopePath = new URL(registration.scope).pathname;
        if (regScopePath !== expectedScopePath && import.meta.env.PROD) {
          registration.update().catch(() => {});
        }
      },
      onRegisterError() {
        // Silent in restricted preview environments
      },
    });
  } catch {
    // Graceful fallback if virtual SW registration is unavailable
  }
}

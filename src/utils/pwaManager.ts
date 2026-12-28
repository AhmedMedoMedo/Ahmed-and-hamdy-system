import { registerSW } from 'virtual:pwa-register';
import type { AuthRole, TenantData } from '../context/AuthContext';
import type { PWAIconSet } from './iconProcessor';

const MAIN_APP_ID = 'ahmed-and-hamdy';
const MAIN_APP_NAME = 'Ahmed And Hamdy';
const MAIN_APP_DESCRIPTION =
  'نظام متكامل لإدارة الحسابات والمعاملات المالية والقيود مع العمل بدون إنترنت والمزامنة السحابية.';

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

export function applyDynamicManifest({ role, tenantData, iconSet }: ApplyManifestOptions): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const baseHref = getBaseHref();
  const isTenant = role === 'tenant' && Boolean(tenantData);
  const urlSlug = getUrlTenantSlug();

  const instanceSlug = isTenant
    ? buildTenantSlug(tenantData)
    : urlSlug || MAIN_APP_ID;

  const isSubInstance = isTenant || Boolean(urlSlug);

  const appName = isTenant && tenantData?.name?.trim()
    ? tenantData.name.trim()
    : MAIN_APP_NAME;

  const shortName = isTenant && tenantData?.name?.trim()
    ? getShortName(tenantData.name)
    : 'Ahmed&Hamdy';

  const startUrl = isSubInstance
    ? `${baseHref}?tenant=${encodeURIComponent(instanceSlug)}`
    : baseHref;

  const manifestId = isSubInstance
    ? `${baseHref}?tenant=${encodeURIComponent(instanceSlug)}`
    : `${baseHref}?app=${MAIN_APP_ID}`;

  const default192 = resolveAssetUrl('pwa-192x192.png');
  const default512 = resolveAssetUrl('pwa-512x512.png');
  const defaultMaskable512 = resolveAssetUrl('pwa-maskable-512x512.png');
  const defaultAppleTouch = resolveAssetUrl('apple-touch-icon.png');

  const resolvedIcon192 = iconSet?.icon192 || (isTenant && tenantData?.logoUrl ? resolveAssetUrl(tenantData.logoUrl) : default192);
  const resolvedIcon512 = iconSet?.icon512 || (isTenant && tenantData?.logoUrl ? resolveAssetUrl(tenantData.logoUrl) : default512);
  const resolvedMaskable512 = iconSet?.maskable512 || (isTenant && tenantData?.logoUrl ? resolvedIcon512 : defaultMaskable512);
  const resolvedAppleTouch = iconSet?.appleTouchIcon || (isTenant && tenantData?.logoUrl ? resolvedIcon192 : defaultAppleTouch);

  const hasProcessedPng = Boolean(iconSet) || !(isTenant && tenantData?.logoUrl);
  const iconType = hasProcessedPng ? 'image/png' : undefined;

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

  const dynamicManifest = {
    id: manifestId,
    name: isTenant ? `${appName} - إدارة الحسابات` : `${MAIN_APP_NAME} - إدارة الحسابات`,
    short_name: shortName,
    description: MAIN_APP_DESCRIPTION,
    display: 'standalone',
    orientation: 'portrait',
    start_url: startUrl,
    scope: baseHref,
    theme_color: '#0f172a',
    background_color: '#0f172a',
    dir: 'rtl',
    lang: 'ar',
    icons: [
      {
        src: resolvedIcon192,
        sizes: '192x192',
        ...(iconType ? { type: iconType } : {}),
        purpose: 'any',
      },
      {
        src: resolvedIcon512,
        sizes: '512x512',
        ...(iconType ? { type: iconType } : {}),
        purpose: 'any',
      },
      {
        src: resolvedMaskable512,
        sizes: '512x512',
        ...(iconType ? { type: iconType } : {}),
        purpose: 'maskable',
      },
    ],
  };

  try {
    const manifestJson = JSON.stringify(dynamicManifest);
    const blob = new Blob([manifestJson], { type: 'application/manifest+json' });
    const nextBlobUrl = URL.createObjectURL(blob);

    const existingLinks = Array.from(document.querySelectorAll('link[rel="manifest"]')) as HTMLLinkElement[];
    let manifestLink = existingLinks[0] || null;
    if (!manifestLink) {
      manifestLink = document.createElement('link');
      manifestLink.rel = 'manifest';
      document.head.appendChild(manifestLink);
    } else if (existingLinks.length > 1) {
      existingLinks.slice(1).forEach((dup) => dup.remove());
    }

    manifestLink.setAttribute('href', nextBlobUrl);

    // Revoke only the superseded blob URL so the active manifest stays valid for install prompts
    const previousUrl = activeManifestBlobUrl;
    activeManifestBlobUrl = nextBlobUrl;
    if (previousUrl && previousUrl !== nextBlobUrl) {
      window.setTimeout(() => {
        try {
          URL.revokeObjectURL(previousUrl);
        } catch {
          // Ignore revoke errors
        }
      }, 2000);
    }
  } catch {
    // Keep existing manifest link if Blob creation is unavailable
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

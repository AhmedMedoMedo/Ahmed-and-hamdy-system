import { registerSW } from 'virtual:pwa-register';
import type { AuthRole, TenantData } from '../context/AuthContext';
import type { PWAIconSet } from './iconProcessor';

const MAIN_APP_ID = 'ahmed-and-hamdy';
const MAIN_APP_NAME = 'Ahmed And Hamdy';
const MAIN_APP_DESCRIPTION =
  'نظام متكامل لإدارة الحسابات والمعاملات المالية والقيود مع العمل بدون إنترنت والمزامنة السحابية.';
const TENANT_PWA_CACHE = 'tenant-pwa-assets-v1';
const TENANT_PWA_META_KEY = 'ah_tenant_pwa_active_v1';
const DEFAULT_THEME_COLOR = '#0f172a';

let swInitialized = false;
let controllerUpgradeBound = false;
let pendingSwManifestUrl: string | null = null;

interface StoredTenantPWAMeta {
  slug: string;
  name: string;
  shortName: string;
  themeColor: string;
  manifestPath: string;
  swCached: boolean;
  appleTouchIcon?: string;
  icon192?: string;
}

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
  if (
    path.startsWith('http://') ||
    path.startsWith('https://') ||
    path.startsWith('data:') ||
    path.startsWith('blob:')
  ) {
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

export function buildTenantSlug(
  tenant: Pick<TenantData, 'id' | 'pin' | 'name'> | null | undefined
): string {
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

export function isStaticHasaballahVariant(): boolean {
  return (
    import.meta.env.VITE_APP_VARIANT === 'hasaballah' ||
    (typeof document !== 'undefined' &&
      document.documentElement.getAttribute('data-pwa-variant') === 'hasaballah')
  );
}

function dataUrlToBlob(dataUrl: string, fallbackMime = 'image/png'): Blob | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const header = dataUrl.slice(0, commaIdx);
    const mimeMatch = header.match(/data:([^;]+)/);
    const mime = mimeMatch ? mimeMatch[1] : fallbackMime;
    const binary = atob(dataUrl.slice(commaIdx + 1));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

function setSingleManifestLink(href: string): void {
  if (typeof document === 'undefined') return;
  const existing = Array.from(
    document.querySelectorAll('link[rel="manifest"]')
  ) as HTMLLinkElement[];

  let primary = existing[0] || null;
  if (!primary) {
    primary = document.createElement('link');
    primary.rel = 'manifest';
    document.head.insertBefore(primary, document.head.firstChild);
  }
  primary.setAttribute('href', href);

  // Remove any duplicate manifest links so browsers always read the active branch manifest
  for (let i = 1; i < existing.length; i += 1) {
    existing[i].remove();
  }
}

function saveTenantPWAMeta(meta: StoredTenantPWAMeta | null): void {
  try {
    if (meta) {
      localStorage.setItem(TENANT_PWA_META_KEY, JSON.stringify(meta));
    } else {
      localStorage.removeItem(TENANT_PWA_META_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

function ensureControllerUpgradeListener(): void {
  if (controllerUpgradeBound || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }
  controllerUpgradeBound = true;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (pendingSwManifestUrl) {
      setSingleManifestLink(pendingSwManifestUrl);
    }
  });
}

function updateHeadMeta({
  title,
  shortName,
  themeColor,
  appleTouchIcon,
  favicon,
}: {
  title: string;
  shortName: string;
  themeColor: string;
  appleTouchIcon: string;
  favicon: string;
}): void {
  document.title = title;

  let appleTitleMeta = document.querySelector('meta[name="apple-mobile-web-app-title"]');
  if (!appleTitleMeta) {
    appleTitleMeta = document.createElement('meta');
    appleTitleMeta.setAttribute('name', 'apple-mobile-web-app-title');
    document.head.appendChild(appleTitleMeta);
  }
  appleTitleMeta.setAttribute('content', shortName);

  let themeColorMeta = document.querySelector('meta[name="theme-color"]');
  if (!themeColorMeta) {
    themeColorMeta = document.createElement('meta');
    themeColorMeta.setAttribute('name', 'theme-color');
    document.head.appendChild(themeColorMeta);
  }
  themeColorMeta.setAttribute('content', themeColor);

  let appleTouchLink = document.querySelector(
    'link[rel="apple-touch-icon"]'
  ) as HTMLLinkElement | null;
  if (!appleTouchLink) {
    appleTouchLink = document.createElement('link');
    appleTouchLink.rel = 'apple-touch-icon';
    document.head.appendChild(appleTouchLink);
  }
  appleTouchLink.href = appleTouchIcon;
  appleTouchLink.setAttribute('sizes', '180x180');

  let faviconLink = document.querySelector('link[rel="icon"]') as HTMLLinkElement | null;
  if (!faviconLink) {
    faviconLink = document.createElement('link');
    faviconLink.rel = 'icon';
    faviconLink.type = 'image/png';
    document.head.appendChild(faviconLink);
  }
  faviconLink.href = favicon;
}

export function ensureDefaultDarkModeForTenant(isTenant: boolean): void {
  if (typeof window === 'undefined' || !isTenant) return;
  try {
    const sessionRaw = localStorage.getItem('ah_saas_auth_session_v1');
    let tenantKey = 'account_app_theme';
    if (sessionRaw) {
      const parsed = JSON.parse(sessionRaw) as {
        role?: string;
        tenantData?: { pin?: string; id?: string };
      };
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
    if (saved === null || saved === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  } catch {
    document.documentElement.classList.add('dark');
  }
}

async function cacheTenantPWAAssets({
  slug,
  manifestObj,
  iconSet,
}: {
  slug: string;
  manifestObj: Record<string, unknown>;
  iconSet: PWAIconSet | null;
}): Promise<boolean> {
  if (typeof caches === 'undefined') return false;
  try {
    const baseHref = getBaseHref();
    const cache = await caches.open(TENANT_PWA_CACHE);
    const manifestUrl = new URL(`tenant-pwa/${slug}/manifest.json`, baseHref).href;

    await cache.put(
      manifestUrl,
      new Response(JSON.stringify(manifestObj), {
        status: 200,
        headers: {
          'Content-Type': 'application/manifest+json; charset=utf-8',
          'Cache-Control': 'no-cache',
        },
      })
    );

    if (iconSet) {
      const iconEntries: Array<[string, string]> = [
        [`tenant-pwa/${slug}/pwa-192x192.png`, iconSet.icon192],
        [`tenant-pwa/${slug}/pwa-512x512.png`, iconSet.icon512],
        [`tenant-pwa/${slug}/pwa-maskable-512x512.png`, iconSet.maskable512],
        [`tenant-pwa/${slug}/apple-touch-icon.png`, iconSet.appleTouchIcon],
      ];

      await Promise.all(
        iconEntries.map(async ([relPath, dataUrl]) => {
          const blob = dataUrlToBlob(dataUrl, 'image/png');
          if (!blob) return;
          const absUrl = new URL(relPath, baseHref).href;
          await cache.put(
            absUrl,
            new Response(blob, {
              status: 200,
              headers: {
                'Content-Type': 'image/png',
                'Cache-Control': 'public, max-age=604800',
              },
            })
          );
        })
      );
    }

    return true;
  } catch {
    return false;
  }
}

export interface ApplyManifestOptions {
  role: AuthRole;
  tenantData: TenantData | null;
  iconSet?: PWAIconSet | null;
}

export function applyDynamicManifest({ role, tenantData, iconSet }: ApplyManifestOptions): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const isStaticHasaballah = isStaticHasaballahVariant();
  const isTenant = role === 'tenant' && Boolean(tenantData);
  const baseHref = getBaseHref();

  // Main app / logged-out main app: restore static main manifest & branding
  if (!isTenant && !isStaticHasaballah) {
    pendingSwManifestUrl = null;
    saveTenantPWAMeta(null);
    updateHeadMeta({
      title: MAIN_APP_NAME,
      shortName: 'Ahmed&Hamdy',
      themeColor: DEFAULT_THEME_COLOR,
      appleTouchIcon: resolveAssetUrl('apple-touch-icon.png'),
      favicon: resolveAssetUrl('pwa-192x192.png'),
    });
    setSingleManifestLink('./manifest.json');
    return;
  }

  // Static Hasaballah build without custom uploaded logo keeps its real static HTTP 200 manifest & PNGs
  if (isStaticHasaballah && !tenantData?.logoUrl && !(tenantData?.name?.trim())) {
    pendingSwManifestUrl = null;
    updateHeadMeta({
      title: 'حسب الله - إدارة الحسابات',
      shortName: 'حسب الله',
      themeColor: DEFAULT_THEME_COLOR,
      appleTouchIcon: resolveAssetUrl('apple-touch-icon.png'),
      favicon: resolveAssetUrl('pwa-192x192.png'),
    });
    setSingleManifestLink('./manifest.json');
    return;
  }

  const slug = isTenant && tenantData ? buildTenantSlug(tenantData) : 'hasaballah';
  const branchName =
    tenantData?.name?.trim() || (isStaticHasaballah ? 'حسب الله' : MAIN_APP_NAME);
  const shortName = getShortName(branchName);
  const themeColor = DEFAULT_THEME_COLOR;

  const hasCustomLogo = Boolean(iconSet) || Boolean(tenantData?.logoUrl);
  const default192 = resolveAssetUrl('pwa-192x192.png');
  const default512 = resolveAssetUrl('pwa-512x512.png');
  const defaultMaskable = resolveAssetUrl(
    isStaticHasaballah ? 'pwa-512x512.png' : 'pwa-maskable-512x512.png'
  );
  const defaultAppleTouch = resolveAssetUrl('apple-touch-icon.png');

  const resolvedAppleTouch =
    iconSet?.appleTouchIcon ||
    (tenantData?.logoUrl ? resolveAssetUrl(tenantData.logoUrl) : defaultAppleTouch);
  const resolvedFavicon =
    iconSet?.icon192 ||
    (tenantData?.logoUrl ? resolveAssetUrl(tenantData.logoUrl) : default192);

  updateHeadMeta({
    title: branchName,
    shortName,
    themeColor,
    appleTouchIcon: resolvedAppleTouch,
    favicon: resolvedFavicon,
  });

  // For static Hasaballah build where the tenant hasn't uploaded a custom logo, keep real static manifest.json
  if (isStaticHasaballah && !hasCustomLogo) {
    pendingSwManifestUrl = null;
    setSingleManifestLink('./manifest.json');
    return;
  }

  const startUrl = isStaticHasaballah
    ? baseHref
    : `${baseHref}?tenant=${encodeURIComponent(slug)}`;
  const manifestId = isStaticHasaballah
    ? `${baseHref}?app=hasaballah`
    : `${baseHref}?tenant=${encodeURIComponent(slug)}`;

  const manifestRelPath = `./tenant-pwa/${slug}/manifest.json`;
  const manifestAbsUrl = new URL(`tenant-pwa/${slug}/manifest.json`, baseHref).href;

  // Use SW-cached HTTP 200 PNG paths when iconSet was generated, otherwise fallback to static/logo URLs
  const swIcon192 = iconSet
    ? new URL(`tenant-pwa/${slug}/pwa-192x192.png`, baseHref).href
    : tenantData?.logoUrl
    ? resolveAssetUrl(tenantData.logoUrl)
    : default192;
  const swIcon512 = iconSet
    ? new URL(`tenant-pwa/${slug}/pwa-512x512.png`, baseHref).href
    : tenantData?.logoUrl
    ? resolveAssetUrl(tenantData.logoUrl)
    : default512;
  const swMaskable512 = iconSet
    ? new URL(`tenant-pwa/${slug}/pwa-maskable-512x512.png`, baseHref).href
    : tenantData?.logoUrl
    ? resolveAssetUrl(tenantData.logoUrl)
    : defaultMaskable;

  const isPngIcons = Boolean(iconSet) || !tenantData?.logoUrl;

  const swManifestObj = {
    id: manifestId,
    name: `${branchName} - إدارة الحسابات`,
    short_name: shortName,
    description: MAIN_APP_DESCRIPTION,
    display: 'standalone',
    orientation: 'portrait',
    start_url: startUrl,
    scope: baseHref,
    theme_color: themeColor,
    background_color: DEFAULT_THEME_COLOR,
    dir: 'rtl',
    lang: 'ar',
    icons: [
      {
        src: swIcon192,
        sizes: '192x192',
        ...(isPngIcons ? { type: 'image/png' } : {}),
        purpose: 'any',
      },
      {
        src: swIcon512,
        sizes: '512x512',
        ...(isPngIcons ? { type: 'image/png' } : {}),
        purpose: 'any',
      },
      {
        src: swMaskable512,
        sizes: '512x512',
        ...(isPngIcons ? { type: 'image/png' } : {}),
        purpose: 'maskable',
      },
    ],
  };

  // Inline data: fallback (used only while waiting for Service Worker controller on first visit)
  const dataManifestObj = {
    ...swManifestObj,
    icons: iconSet
      ? [
          {
            src: iconSet.icon192,
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: iconSet.icon512,
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: iconSet.maskable512,
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ]
      : swManifestObj.icons,
  };

  const dataManifestUrl = `data:application/manifest+json;charset=utf-8,${encodeURIComponent(
    JSON.stringify(dataManifestObj)
  )}`;

  const hasSwController =
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    Boolean(navigator.serviceWorker.controller);

  ensureControllerUpgradeListener();
  pendingSwManifestUrl = manifestAbsUrl;

  // Apply immediately before beforeinstallprompt fires
  setSingleManifestLink(hasSwController ? manifestAbsUrl : dataManifestUrl);

  // Persist manifest + PNG icons in Cache Storage so tenant-sw.js serves HTTP 200 immediately on reload
  void cacheTenantPWAAssets({
    slug,
    manifestObj: swManifestObj,
    iconSet: iconSet || null,
  }).then((cached) => {
    saveTenantPWAMeta({
      slug,
      name: branchName,
      shortName,
      themeColor,
      manifestPath: manifestRelPath,
      swCached: cached,
      appleTouchIcon:
        iconSet?.appleTouchIcon && iconSet.appleTouchIcon.length < 120_000
          ? iconSet.appleTouchIcon
          : undefined,
      icon192:
        iconSet?.icon192 && iconSet.icon192.length < 120_000
          ? iconSet.icon192
          : undefined,
    });

    if (cached && hasSwController && pendingSwManifestUrl === manifestAbsUrl) {
      setSingleManifestLink(manifestAbsUrl);
    }
  });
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

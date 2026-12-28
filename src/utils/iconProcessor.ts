export interface PWAIconSet {
  icon192: string;
  icon512: string;
  maskable512: string;
  appleTouchIcon: string;
}

export interface ProcessedTenantLogo {
  logoDataUrl: string;
  icons: PWAIconSet;
  format: 'png' | 'webp' | 'jpeg';
  sizeBytes: number;
}

const FIRESTORE_LOGO_SAFE_LIMIT = 180_000;
const DEFAULT_DARK_BG = '#0f172a';
const DEFAULT_LIGHT_BG = '#ffffff';

const iconSetCache = new Map<string, PWAIconSet>();

function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  const base64 = dataUrl.slice(commaIdx + 1);
  return Math.floor((base64.length * 3) / 4);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Invalid file data'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith('data:') && !src.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = src;
  });
}

function sampleCornerBackground(img: HTMLImageElement): { color: string; isTransparent: boolean } {
  try {
    const sampleSize = 32;
    const canvas = document.createElement('canvas');
    canvas.width = sampleSize;
    canvas.height = sampleSize;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return { color: DEFAULT_DARK_BG, isTransparent: true };

    ctx.drawImage(img, 0, 0, sampleSize, sampleSize);
    const coords = [
      [1, 1],
      [sampleSize - 2, 1],
      [1, sampleSize - 2],
      [sampleSize - 2, sampleSize - 2],
    ];

    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let opaqueCount = 0;

    for (const [x, y] of coords) {
      const pixel = ctx.getImageData(x, y, 1, 1).data;
      if (pixel[3] >= 200) {
        rSum += pixel[0];
        gSum += pixel[1];
        bSum += pixel[2];
        opaqueCount += 1;
      }
    }

    if (opaqueCount < 3) {
      return { color: DEFAULT_DARK_BG, isTransparent: true };
    }

    const r = Math.round(rSum / opaqueCount);
    const g = Math.round(gSum / opaqueCount);
    const b = Math.round(bSum / opaqueCount);

    // If corner is very close to pure white, return clean white
    if (r >= 242 && g >= 242 && b >= 242) {
      return { color: DEFAULT_LIGHT_BG, isTransparent: false };
    }

    const toHex = (n: number) => n.toString(16).padStart(2, '0');
    return { color: `#${toHex(r)}${toHex(g)}${toHex(b)}`, isTransparent: false };
  } catch {
    return { color: DEFAULT_DARK_BG, isTransparent: true };
  }
}

export interface RenderSquareOptions {
  size: number;
  paddingRatio: number;
  backgroundColor: string;
  mode?: 'contain' | 'cover';
  mimeType?: 'image/png' | 'image/webp' | 'image/jpeg';
  quality?: number;
}

function renderSquareFromImage(img: HTMLImageElement, options: RenderSquareOptions): string {
  const {
    size,
    paddingRatio,
    backgroundColor,
    mode = 'contain',
    mimeType = 'image/png',
    quality = 0.92,
  } = options;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Solid full-bleed background prevents black iOS corners & maskable artifacts
  ctx.fillStyle = backgroundColor;
  ctx.fillRect(0, 0, size, size);

  const safeRatio = Math.max(0, Math.min(0.28, paddingRatio));
  const innerSize = Math.max(1, Math.round(size * (1 - safeRatio * 2)));
  const offset = Math.round((size - innerSize) / 2);

  const srcW = Math.max(1, img.naturalWidth || img.width);
  const srcH = Math.max(1, img.naturalHeight || img.height);

  if (mode === 'cover') {
    const side = Math.min(srcW, srcH);
    const sx = Math.round((srcW - side) / 2);
    const sy = Math.round((srcH - side) / 2);
    ctx.drawImage(img, sx, sy, side, side, offset, offset, innerSize, innerSize);
  } else {
    const scale = Math.min(innerSize / srcW, innerSize / srcH);
    const drawW = Math.max(1, Math.round(srcW * scale));
    const drawH = Math.max(1, Math.round(srcH * scale));
    const dx = Math.round((size - drawW) / 2);
    const dy = Math.round((size - drawH) / 2);
    ctx.drawImage(img, 0, 0, srcW, srcH, dx, dy, drawW, drawH);
  }

  const dataUrl = canvas.toDataURL(mimeType, mimeType === 'image/png' ? undefined : quality);
  if (mimeType === 'image/webp' && !dataUrl.startsWith('data:image/webp')) {
    return canvas.toDataURL('image/jpeg', quality);
  }
  return dataUrl;
}

function buildIconSetFromImage(img: HTMLImageElement): PWAIconSet {
  const { color: cornerBg, isTransparent } = sampleCornerBackground(img);
  const bg = isTransparent ? DEFAULT_DARK_BG : cornerBg;

  return {
    icon192: renderSquareFromImage(img, {
      size: 192,
      paddingRatio: 0.06,
      backgroundColor: bg,
      mode: 'contain',
      mimeType: 'image/png',
    }),
    icon512: renderSquareFromImage(img, {
      size: 512,
      paddingRatio: 0.06,
      backgroundColor: bg,
      mode: 'contain',
      mimeType: 'image/png',
    }),
    maskable512: renderSquareFromImage(img, {
      size: 512,
      paddingRatio: 0.14,
      backgroundColor: bg,
      mode: 'contain',
      mimeType: 'image/png',
    }),
    appleTouchIcon: renderSquareFromImage(img, {
      size: 180,
      paddingRatio: 0.08,
      backgroundColor: bg,
      mode: 'contain',
      mimeType: 'image/png',
    }),
  };
}

export async function generatePWAIconSet(source: string): Promise<PWAIconSet | null> {
  const trimmed = source.trim();
  if (!trimmed) return null;

  const cached = iconSetCache.get(trimmed);
  if (cached) return cached;

  try {
    const img = await loadImage(trimmed);
    const set = buildIconSetFromImage(img);
    if (iconSetCache.size > 20) {
      const oldestKey = iconSetCache.keys().next().value;
      if (oldestKey) iconSetCache.delete(oldestKey);
    }
    iconSetCache.set(trimmed, set);
    return set;
  } catch {
    return null;
  }
}

export async function processUploadedTenantLogo(file: File): Promise<ProcessedTenantLogo> {
  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImage(rawDataUrl);
  const { color: cornerBg, isTransparent } = sampleCornerBackground(img);
  const bg = isTransparent ? DEFAULT_DARK_BG : cornerBg;

  const icons = buildIconSetFromImage(img);

  // Prefer crisp 1:1 padded PNG fitting comfortably inside Firestore doc limits
  let logoDataUrl = renderSquareFromImage(img, {
    size: 256,
    paddingRatio: 0.06,
    backgroundColor: bg,
    mode: 'contain',
    mimeType: 'image/png',
  });
  let format: 'png' | 'webp' | 'jpeg' = 'png';

  if (logoDataUrl.length > FIRESTORE_LOGO_SAFE_LIMIT) {
    logoDataUrl = icons.icon192;
  }

  if (logoDataUrl.length > FIRESTORE_LOGO_SAFE_LIMIT) {
    const webp = renderSquareFromImage(img, {
      size: 256,
      paddingRatio: 0.06,
      backgroundColor: bg,
      mode: 'contain',
      mimeType: 'image/webp',
      quality: 0.82,
    });
    if (webp.startsWith('data:image/webp')) {
      logoDataUrl = webp;
      format = 'webp';
    } else {
      logoDataUrl = renderSquareFromImage(img, {
        size: 256,
        paddingRatio: 0.06,
        backgroundColor: bg,
        mode: 'contain',
        mimeType: 'image/jpeg',
        quality: 0.82,
      });
      format = 'jpeg';
    }
  }

  iconSetCache.set(logoDataUrl, icons);

  return {
    logoDataUrl,
    icons,
    format,
    sizeBytes: estimateDataUrlBytes(logoDataUrl),
  };
}

export type CustomBackgroundMode = 'contain' | 'cover' | 'tile';

export interface CustomBackgroundConfig {
  imageDataUrl: string | null;
  fileName: string;
  mode: CustomBackgroundMode;
  opacityPct: number;
  scalePct: number;
}

const CUSTOM_BG_STORAGE_KEY = 'bwj_custom_bg_logo_v1';

export const DEFAULT_CUSTOM_BACKGROUND: CustomBackgroundConfig = {
  imageDataUrl: null,
  fileName: '',
  mode: 'contain',
  opacityPct: 32,
  scalePct: 85,
};

export function loadCustomBackground(): CustomBackgroundConfig {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_CUSTOM_BACKGROUND };
  }
  try {
    const raw = window.localStorage.getItem(CUSTOM_BG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CUSTOM_BACKGROUND };
    const parsed = JSON.parse(raw) as Partial<CustomBackgroundConfig>;
    const mode: CustomBackgroundMode =
      parsed.mode === 'cover' || parsed.mode === 'tile' || parsed.mode === 'contain'
        ? parsed.mode
        : 'contain';
    const opacityPct =
      typeof parsed.opacityPct === 'number' && Number.isFinite(parsed.opacityPct)
        ? Math.max(10, Math.min(85, Math.round(parsed.opacityPct)))
        : DEFAULT_CUSTOM_BACKGROUND.opacityPct;
    const scalePct =
      typeof parsed.scalePct === 'number' && Number.isFinite(parsed.scalePct)
        ? Math.max(35, Math.min(140, Math.round(parsed.scalePct)))
        : DEFAULT_CUSTOM_BACKGROUND.scalePct;

    return {
      imageDataUrl:
        typeof parsed.imageDataUrl === 'string' && parsed.imageDataUrl.startsWith('data:image/')
          ? parsed.imageDataUrl
          : null,
      fileName: typeof parsed.fileName === 'string' ? parsed.fileName : '',
      mode,
      opacityPct,
      scalePct,
    };
  } catch {
    return { ...DEFAULT_CUSTOM_BACKGROUND };
  }
}

export function saveCustomBackground(config: CustomBackgroundConfig): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(CUSTOM_BG_STORAGE_KEY, JSON.stringify(config));
    return true;
  } catch {
    return false;
  }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('ไม่สามารถอ่านไฟล์ภาพได้'));
      }
    };
    reader.onerror = () => reject(new Error('อ่านไฟล์ภาพไม่สำเร็จ'));
    reader.readAsDataURL(file);
  });
}

export async function processUploadedLogoFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('กรุณาเลือกไฟล์รูปภาพ (PNG, JPG, WEBP หรือ SVG)');
  }

  const rawDataUrl = await readFileAsDataUrl(file);

  // Keep lightweight SVGs directly so vector logos stay crisp
  if (file.type === 'image/svg+xml' && rawDataUrl.length < 700_000) {
    return rawDataUrl;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 1400;
        const srcW = img.naturalWidth || img.width || 1024;
        const srcH = img.naturalHeight || img.height || 1024;
        const ratio = Math.min(1, maxDim / Math.max(srcW, srcH));
        const targetW = Math.max(1, Math.round(srcW * ratio));
        const targetH = Math.max(1, Math.round(srcH * ratio));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }
        ctx.clearRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);

        // Preserve transparency with WebP (high compression + alpha), fallback to PNG/JPEG
        const webpUrl = canvas.toDataURL('image/webp', 0.88);
        if (webpUrl.startsWith('data:image/webp') && webpUrl.length < 1_800_000) {
          resolve(webpUrl);
          return;
        }
        const jpegUrl = canvas.toDataURL('image/jpeg', 0.86);
        resolve(jpegUrl.length < rawDataUrl.length ? jpegUrl : rawDataUrl);
      } catch {
        resolve(rawDataUrl);
      }
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

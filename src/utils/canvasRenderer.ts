import type {
  AspectRatioPreset,
  BackgroundRemovalConfig,
  ClipTransition,
  FilterPreset,
  MotionTransform,
  OverlayAnimationPreset,
  OverlayLayerItem,
  TextOverlayItem,
  TimelineEffectItem,
  TimelineEffectType,
  VideoFilters,
  VideoFitMode,
} from '../types/editor';
import {
  applyChromaKeyToCanvas,
  applyMaskToCanvas,
  getCachedMaskOrSchedule,
} from './backgroundRemover';
import {
  drawDiscoFx,
  drawFx34FrameTransforms,
  drawFx34OverlayEffects,
  drawFx34RevealAndClosures,
} from './fx34Renderer';
import {getStickerImageElement} from './stickerRenderer';

export const ASPECT_RATIO_DIMENSIONS: Record<
  AspectRatioPreset,
  {width: number; height: number; label: string; subtitle: string}
> = {
  '16:9': {width: 1920, height: 1080, label: '16:9', subtitle: 'YouTube'},
  '9:16': {width: 1080, height: 1920, label: '9:16', subtitle: 'Reels / Shorts'},
  '1:1': {width: 1440, height: 1440, label: '1:1', subtitle: 'Square'},
  '4:5': {width: 1080, height: 1350, label: '4:5', subtitle: 'IG Portrait'},
};

export const FILTER_PRESET_VALUES: Record<
  FilterPreset,
  Omit<VideoFilters, 'preset'>
> = {
  none: {
    brightness: 100,
    contrast: 100,
    saturation: 100,
    blur: 0,
    hueRotate: 0,
    vignette: 0,
    sharpen: 0,
    faceGlow: 0,
  },
  vibrant: {
    brightness: 105,
    contrast: 112,
    saturation: 148,
    blur: 0,
    hueRotate: 0,
    vignette: 8,
    sharpen: 16,
    faceGlow: 0,
  },
  hdr: {
    brightness: 103,
    contrast: 136,
    saturation: 124,
    blur: 0,
    hueRotate: 0,
    vignette: 16,
    sharpen: 38,
    faceGlow: 0,
  },
  bw: {
    brightness: 104,
    contrast: 120,
    saturation: 0,
    blur: 0,
    hueRotate: 0,
    vignette: 10,
    sharpen: 10,
    faceGlow: 0,
  },
  vintage: {
    brightness: 105,
    contrast: 92,
    saturation: 72,
    blur: 0,
    hueRotate: -8,
    vignette: 35,
    sharpen: 0,
    faceGlow: 0,
  },
  warm: {
    brightness: 106,
    contrast: 104,
    saturation: 125,
    blur: 0,
    hueRotate: -6,
    vignette: 12,
    sharpen: 0,
    faceGlow: 0,
  },
  cinematic: {
    brightness: 95,
    contrast: 124,
    saturation: 88,
    blur: 0,
    hueRotate: 0,
    vignette: 32,
    sharpen: 15,
    faceGlow: 0,
  },
  'teal-orange': {
    brightness: 98,
    contrast: 118,
    saturation: 122,
    blur: 0,
    hueRotate: -4,
    vignette: 26,
    sharpen: 15,
    faceGlow: 0,
  },
  cyberpunk: {
    brightness: 102,
    contrast: 132,
    saturation: 155,
    blur: 0,
    hueRotate: 14,
    vignette: 30,
    sharpen: 20,
    faceGlow: 0,
  },
  noir: {
    brightness: 92,
    contrast: 150,
    saturation: 0,
    blur: 0,
    hueRotate: 0,
    vignette: 55,
    sharpen: 25,
    faceGlow: 0,
  },
  'warm-sunset': {
    brightness: 108,
    contrast: 108,
    saturation: 138,
    blur: 0,
    hueRotate: -12,
    vignette: 22,
    sharpen: 0,
    faceGlow: 0,
  },
  glitch: {
    brightness: 104,
    contrast: 122,
    saturation: 130,
    blur: 0,
    hueRotate: 0,
    vignette: 18,
    sharpen: 20,
    faceGlow: 0,
  },
};

export function buildCanvasFilterString(filters: VideoFilters): string {
  const brightness = clampFinite(filters.brightness, 0, 400, 100);
  const contrast = clampFinite(filters.contrast, 0, 400, 100);
  const saturation = clampFinite(filters.saturation, 0, 400, 100);
  const hueRotate = clampFinite(filters.hueRotate, -360, 360, 0);
  const blur = clampFinite(filters.blur, 0, 60, 0);

  const parts: string[] = [
    `brightness(${brightness}%)`,
    `contrast(${contrast}%)`,
    `saturate(${saturation}%)`,
  ];

  if (hueRotate !== 0) {
    parts.push(`hue-rotate(${hueRotate}deg)`);
  }

  if (blur > 0) {
    parts.push(`blur(${blur}px)`);
  }

  if (filters.preset === 'vintage') {
    parts.push('sepia(38%)');
  } else if (filters.preset === 'warm') {
    parts.push('sepia(20%)');
  } else if (filters.preset === 'warm-sunset') {
    parts.push('sepia(32%)');
  } else if (filters.preset === 'cinematic') {
    parts.push('sepia(10%)');
  }

  return parts.join(' ');
}

const TEXT_FONT_STACKS: Record<string, string> = {
  'Times New Roman': `'Times New Roman', 'Liberation Serif', 'Tinos', Times, serif`,
  Arial: `Arial, 'Liberation Sans', 'Arimo', Helvetica, sans-serif`,
  Calibri: `Calibri, 'Carlito', 'Segoe UI', sans-serif`,
  Aptos: `Aptos, 'Inter', 'Segoe UI', sans-serif`,
  Cambria: `Cambria, 'Caladea', Georgia, serif`,
  Georgia: `Georgia, 'Noto Serif', serif`,
  Verdana: `Verdana, 'DejaVu Sans', 'Noto Sans', Geneva, sans-serif`,
  Tahoma: `Tahoma, 'Noto Sans', Geneva, sans-serif`,
  'Trebuchet MS': `'Trebuchet MS', 'Noto Sans', sans-serif`,
  'Courier New': `'Courier New', 'Cousine', Courier, monospace`,
  'Comic Sans MS': `'Comic Sans MS', 'Comic Neue', cursive`,
  Impact: `Impact, 'Bebas Neue', sans-serif`,
  Poppins: `'Poppins', 'Hind Siliguri', sans-serif`,
  Oswald: `'Oswald', 'Hind Siliguri', sans-serif`,
  Pacifico: `'Pacifico', 'Galada', cursive`,
  'Playfair Display': `'Playfair Display', 'Noto Serif Bengali', Georgia, serif`,
  Montserrat: `'Montserrat', 'Hind Siliguri', sans-serif`,
  Outfit: `'Outfit', 'Hind Siliguri', sans-serif`,
  'Hind Siliguri': `'Hind Siliguri', 'Noto Sans Bengali', sans-serif`,
  'Noto Sans Bengali': `'Noto Sans Bengali', 'Hind Siliguri', sans-serif`,
  Galada: `'Galada', 'Hind Siliguri', cursive`,
  'Noto Serif Bengali': `'Noto Serif Bengali', 'Noto Serif', Georgia, serif`,
  'JetBrains Mono': `'JetBrains Mono', 'Cousine', monospace`,
  'Bebas Neue': `'Bebas Neue', Impact, sans-serif`,
};

export function resolveTextFontStack(fontFamily: string): string {
  return (
    TEXT_FONT_STACKS[fontFamily] ??
    `"${fontFamily}", 'Hind Siliguri', 'Plus Jakarta Sans', sans-serif`
  );
}

export function buildCanvasTextFont(
  fontFamily: string,
  fontSizePx: number
): string {
  const weight =
    fontFamily === 'Bebas Neue' ||
    fontFamily === 'Pacifico' ||
    fontFamily === 'Galada' ||
    fontFamily === 'Impact'
      ? 400
      : fontFamily === 'Noto Sans Bengali'
        ? 800
        : 700;
  return `${weight} ${fontSizePx}px ${resolveTextFontStack(fontFamily)}`;
}

export interface TextOverlayBounds {
  id: string;
  left: number;
  top: number;
  width: number;
  height: number;
  handleX: number;
  handleY: number;
  handleSize: number;
}

export interface OverlayLayerBounds {
  id: string;
  left: number;
  top: number;
  width: number;
  height: number;
  handleX: number;
  handleY: number;
  handleSize: number;
}

export interface RenderFrameResult {
  textBounds: TextOverlayBounds[];
  overlayBounds: OverlayLayerBounds[];
}

export type MediaSourceElement =
  | HTMLVideoElement
  | HTMLImageElement
  | HTMLCanvasElement;

const scratchCanvasPool = new Map<string, HTMLCanvasElement>();
let sharpenOutBuffer: Uint8ClampedArray | null = null;
let neonEdgeOutBuffer: Uint8ClampedArray | null = null;

function getScratchCanvas(key: string): HTMLCanvasElement {
  let c = scratchCanvasPool.get(key);
  if (!c) {
    c = document.createElement('canvas');
    scratchCanvasPool.set(key, c);
  }
  return c;
}

export function pruneRendererScratchPools(activeOverlayIds?: Set<string>) {
  for (const [key, canvas] of scratchCanvasPool.entries()) {
    if (key.startsWith('chroma-overlay-') || key.startsWith('ai-overlay-')) {
      const id = key.replace(/^(?:chroma|ai)-overlay-/, '');
      if (activeOverlayIds && !activeOverlayIds.has(id)) {
        canvas.width = 0;
        canvas.height = 0;
        scratchCanvasPool.delete(key);
      }
    }
  }
}

export function clearRendererScratchPools() {
  for (const canvas of scratchCanvasPool.values()) {
    canvas.width = 0;
    canvas.height = 0;
  }
  scratchCanvasPool.clear();
  sharpenOutBuffer = null;
  neonEdgeOutBuffer = null;
}

function finiteNum(v: number | undefined | null, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function clampFinite(
  v: number | undefined | null,
  min: number,
  max: number,
  fallback = min
): number {
  const n = finiteNum(v, fallback);
  return n < min ? min : n > max ? max : n;
}

function safeRad(r: number, min = 0.5): number {
  return Number.isFinite(r) ? Math.max(min, r) : min;
}

function continuousFadeEnvelope(localTime: number, dur: number): number {
  if (!Number.isFinite(dur) || dur < 0.45) return 1;
  const edge = Math.min(0.16, dur * 0.2);
  const fadeIn = localTime < edge ? clampFinite(localTime / edge, 0, 1, 1) : 1;
  const remaining = Math.max(0, dur - localTime);
  const fadeOut = remaining < edge ? clampFinite(remaining / edge, 0, 1, 1) : 1;
  return Math.min(fadeIn, fadeOut);
}

function resetCanvas2DState(ctx: CanvasRenderingContext2D) {
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function isMediaReady(
  el: MediaSourceElement | null | undefined
): boolean {
  if (!el) return false;
  if (el instanceof HTMLVideoElement) {
    return el.readyState >= 2 && el.videoWidth > 0 && el.videoHeight > 0;
  }
  if (el instanceof HTMLCanvasElement) {
    return el.width > 0 && el.height > 0;
  }
  return el.complete && el.naturalWidth > 0 && el.naturalHeight > 0;
}

function getMediaDims(el: MediaSourceElement): {w: number; h: number} {
  if (el instanceof HTMLVideoElement) {
    return {w: el.videoWidth, h: el.videoHeight};
  }
  if (el instanceof HTMLCanvasElement) {
    return {w: el.width, h: el.height};
  }
  return {w: el.naturalWidth, h: el.naturalHeight};
}

function getCanvasSourceDims(
  source: CanvasImageSource,
  fallbackW: number,
  fallbackH: number
): {w: number; h: number} {
  if (source instanceof HTMLVideoElement) {
    return {w: source.videoWidth || fallbackW, h: source.videoHeight || fallbackH};
  }
  if (source instanceof HTMLImageElement) {
    return {
      w: source.naturalWidth || fallbackW,
      h: source.naturalHeight || fallbackH,
    };
  }
  if (source instanceof HTMLCanvasElement) {
    return {w: source.width || fallbackW, h: source.height || fallbackH};
  }
  return {w: fallbackW, h: fallbackH};
}

function drawCover(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  canvasW: number,
  canvasH: number
) {
  const safeSrcW = Math.max(1, srcW);
  const safeSrcH = Math.max(1, srcH);
  const scale = Math.max(canvasW / safeSrcW, canvasH / safeSrcH);
  const drawW = safeSrcW * scale;
  const drawH = safeSrcH * scale;
  const drawX = (canvasW - drawW) / 2;
  const drawY = (canvasH - drawH) / 2;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, safeSrcW, safeSrcH, drawX, drawY, drawW, drawH);
}

function drawBlurBackdrop(params: {
  ctx: CanvasRenderingContext2D;
  source: CanvasImageSource;
  srcW: number;
  srcH: number;
  canvasWidth: number;
  canvasHeight: number;
  rotateDeg: number;
  flipH: boolean;
  flipV: boolean;
  alpha?: number;
  isExport: boolean;
}) {
  const {
    ctx,
    source,
    srcW,
    srcH,
    canvasWidth,
    canvasHeight,
    rotateDeg,
    flipH,
    flipV,
    alpha = 1,
    isExport,
  } = params;
  if (
    !Number.isFinite(srcW) ||
    !Number.isFinite(srcH) ||
    !Number.isFinite(canvasWidth) ||
    !Number.isFinite(canvasHeight) ||
    srcW <= 0 ||
    srcH <= 0 ||
    canvasWidth <= 0 ||
    canvasHeight <= 0
  ) {
    return;
  }

  const blurScratch = getScratchCanvas('blur-bg-backdrop');
  const maxDim = isExport ? 320 : 200;
  const downScale = Math.min(1, maxDim / Math.max(canvasWidth, canvasHeight));
  const bw = Math.max(32, Math.round(canvasWidth * downScale));
  const bh = Math.max(32, Math.round(canvasHeight * downScale));
  if (blurScratch.width !== bw || blurScratch.height !== bh) {
    blurScratch.width = bw;
    blurScratch.height = bh;
  }

  const bctx = blurScratch.getContext('2d');
  if (!bctx) return;
  bctx.save();
  resetCanvas2DState(bctx);
  bctx.clearRect(0, 0, bw, bh);

  const staticRad = (finiteNum(rotateDeg, 0) * Math.PI) / 180;
  const cosR = Math.abs(Math.cos(staticRad));
  const sinR = Math.abs(Math.sin(staticRad));
  const rotW = Math.max(1, srcW * cosR + srcH * sinR);
  const rotH = Math.max(1, srcW * sinR + srcH * cosR);
  const coverScale = clampFinite(Math.max(bw / rotW, bh / rotH) * 1.12, 0.01, 64, 1);
  const drawW = Math.max(1, srcW * coverScale);
  const drawH = Math.max(1, srcH * coverScale);

  bctx.translate(bw / 2, bh / 2);
  if (staticRad !== 0) bctx.rotate(staticRad);
  bctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
  bctx.filter = `blur(${isExport ? 9 : 7}px) brightness(72%) saturate(112%)`;
  bctx.drawImage(source, 0, 0, srcW, srcH, -drawW / 2, -drawH / 2, drawW, drawH);
  bctx.restore();

  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  ctx.globalAlpha = clampFinite(alpha, 0, 1, 1);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(blurScratch, 0, 0, canvasWidth, canvasHeight);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);
  ctx.restore();
}

function drawSubtleCheckerboard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number
) {
  const tile = 32;
  ctx.fillStyle = '#0D1015';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#151922';
  for (let y = 0; y < h; y += tile) {
    for (let x = 0; x < w; x += tile) {
      if (((x / tile + y / tile) | 0) % 2 === 0) {
        ctx.fillRect(x, y, tile, tile);
      }
    }
  }
}

function applySharpenToCanvas(
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  amount: number,
  maxWidth: number
): HTMLCanvasElement {
  const out = getScratchCanvas('sharpen-pass');
  const scale = Math.min(1, maxWidth / Math.max(srcW, srcH));
  const w = Math.max(8, Math.round(srcW * scale));
  const h = Math.max(8, Math.round(srcH * scale));

  if (out.width !== w || out.height !== h) {
    out.width = w;
    out.height = h;
  }

  const ctx = out.getContext('2d', {willReadFrequently: true});
  if (!ctx) return out;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(source, 0, 0, srcW, srcH, 0, 0, w, h);

  try {
    const imgData = ctx.getImageData(0, 0, w, h);
    const src = imgData.data;
    if (!sharpenOutBuffer || sharpenOutBuffer.length !== src.length) {
      sharpenOutBuffer = new Uint8ClampedArray(src.length);
    }
    const dst = sharpenOutBuffer;
    const strength = Math.min(1.8, (clampFinite(amount, 0, 100, 0) / 100) * 1.4);

    for (let y = 0; y < h; y++) {
      const ym = y > 0 ? y - 1 : 0;
      const yp = y < h - 1 ? y + 1 : h - 1;
      for (let x = 0; x < w; x++) {
        const xm = x > 0 ? x - 1 : 0;
        const xp = x < w - 1 ? x + 1 : w - 1;
        const idx = (y * w + x) * 4;
        const top = (ym * w + x) * 4;
        const bot = (yp * w + x) * 4;
        const left = (y * w + xm) * 4;
        const right = (y * w + xp) * 4;

        for (let c = 0; c < 3; c++) {
          const avg =
            (src[top + c] + src[bot + c] + src[left + c] + src[right + c]) *
            0.25;
          dst[idx + c] = src[idx + c] + (src[idx + c] - avg) * strength;
        }
        dst[idx + 3] = src[idx + 3];
      }
    }

    const dstImg = ctx.createImageData(w, h);
    dstImg.data.set(dst);
    ctx.putImageData(dstImg, 0, 0);
  } catch {
    // fallback to unsharpened draw if tainted
  }
  return out;
}

function resolveCutoutSource(params: {
  key: string;
  source: MediaSourceElement;
  bgRemoval: BackgroundRemovalConfig;
  precomputedMask?: HTMLCanvasElement | null;
  onMaskUpdated?: () => void;
  maxProcessWidth?: number;
}): CanvasImageSource {
  const {
    key,
    source,
    bgRemoval,
    precomputedMask,
    onMaskUpdated,
    maxProcessWidth = 720,
  } = params;

  if (bgRemoval.mode === 'chroma-key') {
    const out = getScratchCanvas(`chroma-${key}`);
    applyChromaKeyToCanvas(
      source,
      out,
      bgRemoval.keyColor,
      bgRemoval.similarity,
      bgRemoval.smoothness,
      maxProcessWidth
    );
    return out;
  }

  if (bgRemoval.mode === 'ai-person') {
    const mask =
      precomputedMask !== undefined
        ? precomputedMask
        : getCachedMaskOrSchedule(key, source, onMaskUpdated);

    if (mask) {
      const out = getScratchCanvas(`ai-${key}`);
      applyMaskToCanvas(
        source,
        mask,
        out,
        bgRemoval.maskBlur,
        maxProcessWidth
      );
      return out;
    }
  }

  return source;
}

function easeInOutQuad(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

interface TimedMotionDelta {
  zoomMultiplier: number;
  offsetX: number;
  offsetY: number;
  angleDeg: number;
  shakeOffsetX: number;
  shakeOffsetY: number;
}

function computeTimedMotionDelta(
  effectItems: TimelineEffectItem[],
  currentTime: number,
  canvasWidth: number,
  canvasHeight: number,
  beatTimes: number[] = []
): TimedMotionDelta {
  let zoomMultiplier = 1;
  let offsetX = 0;
  let offsetY = 0;
  let angleDeg = 0;
  let shakeOffsetX = 0;
  let shakeOffsetY = 0;

  if (
    !Number.isFinite(currentTime) ||
    !Number.isFinite(canvasWidth) ||
    !Number.isFinite(canvasHeight) ||
    canvasWidth <= 0 ||
    canvasHeight <= 0
  ) {
    return {zoomMultiplier, offsetX, offsetY, angleDeg, shakeOffsetX, shakeOffsetY};
  }

  for (const ef of effectItems) {
    if (
      ef.category !== 'motion' &&
      !(ef.category === 'fx34' && ef.type === 'heart-beat')
    ) {
      continue;
    }
    const startT = finiteNum(ef.startTime, 0);
    const endT = finiteNum(ef.endTime, startT);
    if (currentTime < startT || currentTime > endT) continue;

    const dur = Math.max(0.1, endT - startT);
    const rawProgress = clampFinite((currentTime - startT) / dur, 0, 1, 0);
    const progress = easeInOutQuad(rawProgress);
    const strength =
      clampFinite(ef.intensity, 0, 1, 0.5) * clampFinite(ef.opacity, 0, 1, 1);
    if (strength <= 0.005) continue;

    if (ef.type === 'zoom-in' || ef.type === 'zoom-out') {
      const targetScale =
        ef.targetZoom !== undefined
          ? clampFinite(ef.targetZoom / 100, 1.05, 3.0, 1.35)
          : 1 + 1.2 * strength;
      const effScale =
        ef.type === 'zoom-in'
          ? 1 + (targetScale - 1) * progress
          : targetScale - (targetScale - 1) * progress;

      const fx = clampFinite(ef.zoomCenterX, 0, 100, 50) / 100;
      const fy = clampFinite(ef.zoomCenterY, 0, 100, 50) / 100;

      offsetX += (0.5 - fx) * canvasWidth * (effScale - 1);
      offsetY += (0.5 - fy) * canvasHeight * (effScale - 1);
      zoomMultiplier *= effScale;
    } else if (ef.type === 'camera-shake') {
      const t = currentTime;
      const sx =
        (Math.sin(t * 15.2) * 0.62 + Math.cos(t * 25.4) * 0.38) *
        (canvasWidth * 0.018 * strength);
      const sy =
        (Math.cos(t * 17.6) * 0.62 + Math.sin(t * 27.8) * 0.38) *
        (canvasHeight * 0.018 * strength);
      offsetX += sx;
      offsetY += sy;
      shakeOffsetX += sx;
      shakeOffsetY += sy;
      angleDeg += Math.sin(t * 11.5) * 1.9 * strength;
      zoomMultiplier *= 1 + 0.095 * strength;
    } else if (ef.type === 'heartbeat-zoom' || ef.type === 'heart-beat') {
      let pulse = 0;
      if (beatTimes.length > 0) {
        let minDist = 999;
        for (let b = 0; b < beatTimes.length; b++) {
          const dt = currentTime - beatTimes[b];
          if (dt >= 0 && dt < minDist) {
            minDist = dt;
          }
        }
        if (minDist < 0.4) {
          pulse = Math.exp(-minDist * 14);
        }
      } else {
        // Organic 78 BPM lub-dub double pulse
        const period = 60 / 78;
        const phase = Math.max(0, currentTime - startT) % period;
        const lub = Math.exp(-phase * 16);
        const dub =
          phase >= 0.16 ? 0.58 * Math.exp(-(phase - 0.16) * 19) : 0;
        pulse = Math.min(1, lub + dub);
      }
      zoomMultiplier *= 1 + pulse * 0.16 * strength;
    }
  }

  return {
    zoomMultiplier: clampFinite(zoomMultiplier, 0.25, 6.0, 1),
    offsetX: finiteNum(offsetX, 0),
    offsetY: finiteNum(offsetY, 0),
    angleDeg: finiteNum(angleDeg, 0),
    shakeOffsetX: finiteNum(shakeOffsetX, 0),
    shakeOffsetY: finiteNum(shakeOffsetY, 0),
  };
}

function drawTransformedSingleSource(params: {
  ctx: CanvasRenderingContext2D;
  canvasWidth: number;
  canvasHeight: number;
  source: CanvasImageSource;
  naturalW: number;
  naturalH: number;
  fitMode: VideoFitMode;
  filters: VideoFilters;
  motionTransform: MotionTransform;
  timedMotion?: TimedMotionDelta;
  clipProgress: number;
  currentTime: number;
  isExport: boolean;
}) {
  const {
    ctx,
    canvasWidth,
    canvasHeight,
    source,
    naturalW,
    naturalH,
    fitMode,
    filters,
    motionTransform,
    timedMotion,
    clipProgress,
    currentTime,
    isExport,
  } = params;

  if (
    !Number.isFinite(naturalW) ||
    !Number.isFinite(naturalH) ||
    naturalW <= 0 ||
    naturalH <= 0 ||
    canvasWidth <= 0 ||
    canvasHeight <= 0
  ) {
    return;
  }

  const staticRad = (finiteNum(motionTransform.rotate, 0) * Math.PI) / 180;
  const cosR = Math.abs(Math.cos(staticRad));
  const sinR = Math.abs(Math.sin(staticRad));
  const rotW = Math.max(1, naturalW * cosR + naturalH * sinR);
  const rotH = Math.max(1, naturalW * sinR + naturalH * cosR);

  const baseScale =
    fitMode === 'cover'
      ? Math.max(canvasWidth / rotW, canvasHeight / rotH)
      : Math.min(canvasWidth / rotW, canvasHeight / rotH);

  const drawW = finiteNum(naturalW * baseScale, canvasWidth);
  const drawH = finiteNum(naturalH * baseScale, canvasHeight);
  if (drawW <= 0 || drawH <= 0) return;

  let finalSource = source;
  const activeDims = getCanvasSourceDims(source, naturalW, naturalH);
  if (finiteNum(filters.sharpen, 0) > 0 && activeDims.w > 0 && activeDims.h > 0) {
    finalSource = applySharpenToCanvas(
      source,
      activeDims.w,
      activeDims.h,
      filters.sharpen,
      isExport ? 1920 : 1280
    );
  }

  const safeClipProgress = clampFinite(clipProgress, 0, 1, 0);
  const safeTime = finiteNum(currentTime, 0);
  let animZoom = 1;
  let shakeOffsetX = 0;
  let shakeOffsetY = 0;
  let shakeAngleDeg = 0;

  if (motionTransform.preset === 'zoom-in') {
    animZoom = 1 + 0.28 * safeClipProgress;
  } else if (motionTransform.preset === 'zoom-out') {
    animZoom = 1.28 - 0.28 * safeClipProgress;
  } else if (motionTransform.preset === 'camera-shake') {
    const t = safeTime;
    shakeOffsetX =
      (Math.sin(t * 17.3) * 0.6 + Math.cos(t * 29.1) * 0.4) *
      (canvasWidth * 0.014);
    shakeOffsetY =
      (Math.cos(t * 19.7) * 0.6 + Math.sin(t * 31.4) * 0.4) *
      (canvasHeight * 0.014);
    shakeAngleDeg = Math.sin(t * 13.5) * 1.4;
    animZoom = 1.06;
  }

  const timedZoom = timedMotion ? finiteNum(timedMotion.zoomMultiplier, 1) : 1;
  const totalZoom = clampFinite(
    (finiteNum(motionTransform.zoom, 100) / 100) * animZoom * timedZoom,
    0.05,
    8.0,
    1
  );
  const panPxX = finiteNum(
    (finiteNum(motionTransform.panX, 0) / 100) * (canvasWidth * 0.5) +
      shakeOffsetX +
      (timedMotion ? finiteNum(timedMotion.offsetX, 0) : 0),
    0
  );
  const panPxY = finiteNum(
    (finiteNum(motionTransform.panY, 0) / 100) * (canvasHeight * 0.5) +
      shakeOffsetY +
      (timedMotion ? finiteNum(timedMotion.offsetY, 0) : 0),
    0
  );
  const rad = finiteNum(
    ((finiteNum(motionTransform.rotate, 0) +
      shakeAngleDeg +
      (timedMotion ? finiteNum(timedMotion.angleDeg, 0) : 0)) *
      Math.PI) /
      180,
    0
  );
  const scaleX = totalZoom * (motionTransform.flipH ? -1 : 1);
  const scaleY = totalZoom * (motionTransform.flipV ? -1 : 1);

  ctx.save();
  try {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.translate(canvasWidth / 2 + panPxX, canvasHeight / 2 + panPxY);
    if (rad !== 0) ctx.rotate(rad);
    ctx.scale(scaleX, scaleY);
    ctx.filter = buildCanvasFilterString(filters);
    const drawSrcDims = getCanvasSourceDims(finalSource, naturalW, naturalH);
    const safeSrcW = Math.max(1, Math.floor(finiteNum(drawSrcDims.w, naturalW)));
    const safeSrcH = Math.max(1, Math.floor(finiteNum(drawSrcDims.h, naturalH)));
    if (safeSrcW <= 0 || safeSrcH <= 0 || drawW <= 0 || drawH <= 0) return;

    ctx.drawImage(
      finalSource,
      0,
      0,
      safeSrcW,
      safeSrcH,
      -drawW / 2,
      -drawH / 2,
      drawW,
      drawH
    );

    if (filters.preset === 'glitch') {
      const pulse = Math.abs(Math.sin(safeTime * 14.7));
      const offset = finiteNum((4 + pulse * 14) * (canvasWidth / 1280), 0);
      ctx.globalAlpha = 0.32;
      ctx.globalCompositeOperation = 'screen';
      ctx.drawImage(
        finalSource,
        0,
        0,
        safeSrcW,
        safeSrcH,
        -drawW / 2 + offset,
        -drawH / 2,
        drawW,
        drawH
      );
      ctx.drawImage(
        finalSource,
        0,
        0,
        safeSrcW,
        safeSrcH,
        -drawW / 2 - offset,
        -drawH / 2,
        drawW,
        drawH
      );

      const barSeed = Math.sin(safeTime * 23.1);
      if (barSeed > 0.25 && safeSrcH >= 8) {
        const syNorm = clampFinite(barSeed * 0.7 + 0.15, 0, 0.9, 0.2);
        const sliceSrcH = clampFinite(safeSrcH * 0.06, 1, safeSrcH, 8);
        const sliceSy = clampFinite(syNorm * safeSrcH, 0, Math.max(0, safeSrcH - sliceSrcH), 0);
        const sliceY = -drawH / 2 + syNorm * drawH;
        const sliceH = Math.max(4, drawH * 0.06);
        ctx.globalAlpha = 0.45;
        ctx.drawImage(
          finalSource,
          0,
          sliceSy,
          safeSrcW,
          sliceSrcH,
          -drawW / 2 + offset * 2.2,
          sliceY,
          drawW,
          sliceH
        );
      }
    }
  } finally {
    ctx.restore();
    resetCanvas2DState(ctx);
  }
}

function drawColorGradingAndVignette(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  filters: VideoFilters
) {
  if (filters.preset === 'teal-orange') {
    ctx.save();
    const grad = ctx.createLinearGradient(0, 0, canvasWidth, canvasHeight);
    grad.addColorStop(0, 'rgba(13, 148, 136, 0.28)');
    grad.addColorStop(1, 'rgba(249, 115, 22, 0.28)');
    ctx.globalCompositeOperation = 'overlay';
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    ctx.restore();
  } else if (filters.preset === 'cyberpunk') {
    ctx.save();
    const grad = ctx.createLinearGradient(0, 0, canvasWidth, canvasHeight);
    grad.addColorStop(0, 'rgba(236, 72, 153, 0.30)');
    grad.addColorStop(1, 'rgba(6, 182, 212, 0.30)');
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    ctx.restore();
  } else if (filters.preset === 'warm-sunset') {
    ctx.save();
    const grad = ctx.createLinearGradient(0, 0, 0, canvasHeight);
    grad.addColorStop(0, 'rgba(251, 146, 60, 0.28)');
    grad.addColorStop(1, 'rgba(180, 83, 9, 0.22)');
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    ctx.restore();
  } else if (filters.preset === 'cinematic') {
    ctx.save();
    const grad = ctx.createLinearGradient(0, 0, 0, canvasHeight);
    grad.addColorStop(0, 'rgba(30, 58, 138, 0.18)');
    grad.addColorStop(1, 'rgba(180, 120, 60, 0.18)');
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    ctx.restore();
  } else if (filters.preset === 'vintage') {
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle = 'rgba(196, 148, 86, 0.26)';
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    ctx.restore();
  } else if (filters.preset === 'warm') {
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    ctx.restore();
  } else if (filters.preset === 'hdr') {
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    ctx.restore();
  } else if (filters.preset === 'vibrant') {
    ctx.save();
    ctx.globalCompositeOperation = 'overlay';
    ctx.fillStyle = 'rgba(244, 63, 94, 0.10)';
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    ctx.restore();
  }

  if (finiteNum(filters.vignette, 0) > 0 && canvasWidth > 0 && canvasHeight > 0) {
    ctx.save();
    const cx = canvasWidth / 2;
    const cy = canvasHeight / 2;
    const outerR = safeRad(Math.hypot(cx, cy), 2);
    const innerR = Math.min(outerR - 0.5, Math.max(0, outerR * (0.48 - (clampFinite(filters.vignette, 0, 100, 0) / 100) * 0.22)));
    const strength = Math.min(0.92, (clampFinite(filters.vignette, 0, 100, 0) / 100) * 0.88);
    const radGrad = ctx.createRadialGradient(
      cx,
      cy,
      innerR,
      cx,
      cy,
      outerR
    );
    radGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    radGrad.addColorStop(1, `rgba(0, 0, 0, ${strength})`);
    ctx.fillStyle = radGrad;
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    ctx.restore();
  }
}

function drawFaceGlowBeautyPass(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  faceGlow: number
) {
  if (finiteNum(faceGlow, 0) <= 0 || canvasWidth <= 0 || canvasHeight <= 0) return;
  const amount = Math.min(1, Math.max(0, faceGlow / 100));
  const glowCanvas = getScratchCanvas('face-glow-pass');
  const scale = 0.35;
  const gw = Math.max(32, Math.round(canvasWidth * scale));
  const gh = Math.max(32, Math.round(canvasHeight * scale));
  if (glowCanvas.width !== gw || glowCanvas.height !== gh) {
    glowCanvas.width = gw;
    glowCanvas.height = gh;
  }

  const gctx = glowCanvas.getContext('2d');
  if (!gctx) return;
  gctx.clearRect(0, 0, gw, gh);
  gctx.save();
  gctx.filter = `blur(${(3 + amount * 6).toFixed(1)}px) brightness(${108 + Math.round(amount * 18)}%) saturate(${100 + Math.round(amount * 12)}%)`;
  gctx.drawImage(ctx.canvas, 0, 0, gw, gh);
  gctx.restore();

  ctx.save();
  ctx.globalCompositeOperation = 'soft-light';
  ctx.globalAlpha = 0.24 + amount * 0.42;
  ctx.drawImage(glowCanvas, 0, 0, canvasWidth, canvasHeight);

  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = amount * 0.22;
  ctx.drawImage(glowCanvas, 0, 0, canvasWidth, canvasHeight);

  const cx = canvasWidth / 2;
  const cy = canvasHeight * 0.46;
  const r = safeRad(Math.hypot(canvasWidth, canvasHeight) * 0.48, 2);
  const rad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
  rad.addColorStop(0, `rgba(255, 242, 232, ${(amount * 0.14).toFixed(3)})`);
  rad.addColorStop(1, 'rgba(255, 242, 232, 0)');
  ctx.globalAlpha = 1;
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);
  ctx.restore();
}

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0 || 1;
}

function seededRand(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function isPresetType(
  type: TimelineEffectType
): type is Exclude<FilterPreset, 'none'> {
  return type in FILTER_PRESET_VALUES;
}

function drawSnapshotOfCanvas(
  ctx: CanvasRenderingContext2D,
  _canvasWidth: number,
  _canvasHeight: number,
  key = 'timed-effect-snapshot'
): HTMLCanvasElement | null {
  const snapshot = getScratchCanvas(key);
  const backingW = Math.max(1, ctx.canvas.width);
  const backingH = Math.max(1, ctx.canvas.height);
  if (snapshot.width !== backingW || snapshot.height !== backingH) {
    snapshot.width = backingW;
    snapshot.height = backingH;
  }
  const sctx = snapshot.getContext('2d');
  if (!sctx) return null;
  sctx.imageSmoothingEnabled = true;
  sctx.imageSmoothingQuality = 'high';
  sctx.clearRect(0, 0, backingW, backingH);
  sctx.drawImage(ctx.canvas, 0, 0, backingW, backingH);
  return snapshot;
}

function drawGlitchOverlayPass(
  ctx: CanvasRenderingContext2D,
  snapshot: HTMLCanvasElement,
  canvasWidth: number,
  canvasHeight: number,
  currentTime: number,
  intensity: number,
  opacity: number
) {
  const pulse = 0.25 + 0.75 * Math.abs(Math.sin(currentTime * 14.3 + 0.4));
  const shift = (4 + pulse * 18 * intensity) * (canvasWidth / 1280);

  ctx.save();
  // Crisp cyan/magenta micro-aberration shift that preserves center clarity
  ctx.globalAlpha = Math.min(0.62, 0.22 + intensity * 0.36) * opacity;
  ctx.globalCompositeOperation = 'screen';
  ctx.drawImage(snapshot, shift, 0, canvasWidth, canvasHeight);
  ctx.drawImage(snapshot, -shift, 0, canvasWidth, canvasHeight);

  // Clean horizontal glitch displacement bands
  const sliceCount = Math.max(2, Math.round(2 + intensity * 4));
  ctx.globalCompositeOperation = 'source-over';
  for (let i = 0; i < sliceCount; i++) {
    const seed = Math.sin((currentTime + 0.31) * (17.1 + i * 6.3) + i * 2.1);
    if (seed > 0.15) {
      const yNorm = Math.abs(
        Math.sin(i * 4.9 + Math.floor(currentTime * 10) + 0.5)
      );
      const srcY = yNorm * (snapshot.height * 0.88);
      const srcH = Math.max(6, snapshot.height * (0.018 + intensity * 0.028));
      const sliceY = yNorm * (canvasHeight * 0.88);
      const sliceH = Math.max(6, canvasHeight * (0.018 + intensity * 0.028));
      const xOffset =
        (seed >= 0 ? 1 : -1) * Math.max(0.3, Math.abs(seed)) * shift * 1.8;
      ctx.globalAlpha = (0.35 + intensity * 0.45) * opacity;
      ctx.drawImage(
        snapshot,
        0,
        srcY,
        snapshot.width,
        srcH,
        xOffset,
        sliceY,
        canvasWidth,
        sliceH
      );
    }
  }
  ctx.restore();
}

function drawTimedFilterAndGlitchEffects(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  effectItems: TimelineEffectItem[],
  currentTime: number
) {
  for (const ef of effectItems) {
    if (ef.category !== 'filter') continue;
    if (currentTime < ef.startTime || currentTime > ef.endTime) continue;

    const intensity = Math.max(0, Math.min(1, ef.intensity));
    const opacity = Math.max(0, Math.min(1, ef.opacity));
    if (intensity <= 0.01 || opacity <= 0.01) continue;

    const snapshot = drawSnapshotOfCanvas(ctx, canvasWidth, canvasHeight);
    if (!snapshot) continue;

    if (ef.type === 'glitch') {
      drawGlitchOverlayPass(
        ctx,
        snapshot,
        canvasWidth,
        canvasHeight,
        currentTime,
        intensity,
        opacity
      );
      continue;
    }

    if (isPresetType(ef.type)) {
      const target = FILTER_PRESET_VALUES[ef.type];
      const gradedFilters: VideoFilters = {
        preset: ef.type,
        brightness: 100 + (target.brightness - 100) * intensity,
        contrast: 100 + (target.contrast - 100) * intensity,
        saturation: 100 + (target.saturation - 100) * intensity,
        blur: target.blur * intensity,
        hueRotate: target.hueRotate * intensity,
        vignette: target.vignette * intensity * opacity,
        sharpen: 0,
        faceGlow: 0,
      };

      ctx.save();
      ctx.globalAlpha = opacity;
      ctx.filter = buildCanvasFilterString(gradedFilters);
      ctx.drawImage(snapshot, 0, 0, canvasWidth, canvasHeight);
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = opacity * intensity;
      drawColorGradingAndVignette(ctx, canvasWidth, canvasHeight, {
        ...gradedFilters,
        vignette: target.vignette * intensity,
      });
      ctx.restore();
    }
  }
}

/**
 * 60fps Cinematic Glow / Halation: isolates bright highlights on a downscaled
 * scratch canvas and composites a warm dreamy film bloom via Screen blend.
 */
function drawHalationPass(
  ctx: CanvasRenderingContext2D,
  snapshot: HTMLCanvasElement,
  canvasWidth: number,
  canvasHeight: number,
  intensity: number,
  opacity: number,
  isExport: boolean
) {
  const maxDim = isExport ? 420 : 280;
  const scale = Math.min(1, maxDim / Math.max(canvasWidth, canvasHeight));
  const w = Math.max(32, Math.round(canvasWidth * scale));
  const h = Math.max(32, Math.round(canvasHeight * scale));

  const hiCanvas = getScratchCanvas('halation-hi');
  if (hiCanvas.width !== w || hiCanvas.height !== h) {
    hiCanvas.width = w;
    hiCanvas.height = h;
  }
  const hctx = hiCanvas.getContext('2d', {willReadFrequently: true});
  if (!hctx) return;

  hctx.clearRect(0, 0, w, h);
  hctx.drawImage(snapshot, 0, 0, w, h);

  try {
    const img = hctx.getImageData(0, 0, w, h);
    const data = img.data;
    const thresh = 175 - intensity * 45; // 175 -> 130
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      if (lum <= thresh) {
        data[i] = 0;
        data[i + 1] = 0;
        data[i + 2] = 0;
        data[i + 3] = 0;
      } else {
        const k = Math.min(1, (lum - thresh) / (255 - thresh));
        // Subtle warm film halation tint on bright highlights
        data[i] = Math.min(255, Math.round(r * 1.12));
        data[i + 1] = Math.min(255, Math.round(g * 0.96));
        data[i + 2] = Math.min(255, Math.round(b * 0.84));
        data[i + 3] = Math.round(k * 255);
      }
    }
    hctx.putImageData(img, 0, 0);
  } catch {
    // fallback if cross-origin
  }

  const blurCanvas = getScratchCanvas('halation-blur');
  if (blurCanvas.width !== w || blurCanvas.height !== h) {
    blurCanvas.width = w;
    blurCanvas.height = h;
  }
  const bctx = blurCanvas.getContext('2d');
  if (!bctx) return;
  bctx.clearRect(0, 0, w, h);
  bctx.save();
  bctx.filter = `blur(${(6 + intensity * 10).toFixed(1)}px)`;
  bctx.drawImage(hiCanvas, 0, 0, w, h);
  bctx.restore();

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = Math.min(0.95, (0.35 + intensity * 0.6) * opacity);
  ctx.drawImage(blurCanvas, 0, 0, canvasWidth, canvasHeight);
  ctx.restore();
}

/**
 * 60fps Neon Edge / Cyber Glow: crisp glowing rim highlights around high-contrast
 * edges using a fast downscaled Sobel edge pass + Screen bloom.
 */
function drawNeonEdgePass(
  ctx: CanvasRenderingContext2D,
  snapshot: HTMLCanvasElement,
  canvasWidth: number,
  canvasHeight: number,
  intensity: number,
  opacity: number,
  localTime: number,
  isExport: boolean
) {
  const maxDim = isExport ? 420 : 280;
  const scale = Math.min(1, maxDim / Math.max(canvasWidth, canvasHeight));
  const w = Math.max(32, Math.round(canvasWidth * scale));
  const h = Math.max(32, Math.round(canvasHeight * scale));

  const edgeCanvas = getScratchCanvas('neon-edge-raw');
  if (edgeCanvas.width !== w || edgeCanvas.height !== h) {
    edgeCanvas.width = w;
    edgeCanvas.height = h;
  }
  const ectx = edgeCanvas.getContext('2d', {willReadFrequently: true});
  if (!ectx) return;

  ectx.clearRect(0, 0, w, h);
  ectx.drawImage(snapshot, 0, 0, w, h);

  try {
    const img = ectx.getImageData(0, 0, w, h);
    const src = img.data;
    if (!neonEdgeOutBuffer || neonEdgeOutBuffer.length !== src.length) {
      neonEdgeOutBuffer = new Uint8ClampedArray(src.length);
    } else {
      neonEdgeOutBuffer.fill(0);
    }
    const out = neonEdgeOutBuffer;
    const thresh = Math.max(24, 58 - intensity * 26);
    const phase = Math.sin(localTime * 1.4) * 0.5 + 0.5;

    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = (y * w + x) * 4;
        const iL = i - 4;
        const iR = i + 4;
        const iU = i - w * 4;
        const iD = i + w * 4;

        const lumL =
          0.299 * src[iL] + 0.587 * src[iL + 1] + 0.114 * src[iL + 2];
        const lumR =
          0.299 * src[iR] + 0.587 * src[iR + 1] + 0.114 * src[iR + 2];
        const lumU =
          0.299 * src[iU] + 0.587 * src[iU + 1] + 0.114 * src[iU + 2];
        const lumD =
          0.299 * src[iD] + 0.587 * src[iD + 1] + 0.114 * src[iD + 2];

        const mag = Math.abs(lumR - lumL) + Math.abs(lumD - lumU);
        if (mag > thresh) {
          const norm = Math.min(1, (mag - thresh) / 95);
          const mix = (x / w) * 0.7 + phase * 0.3;
          // Electric Cyan -> Cyber Magenta gradient along edges
          out[i] = Math.round(34 + mix * 210);
          out[i + 1] = Math.round(211 - mix * 140);
          out[i + 2] = Math.round(248 - mix * 50);
          out[i + 3] = Math.round(norm * 255);
        }
      }
    }
    const dstImg = ectx.createImageData(w, h);
    dstImg.data.set(out);
    ectx.putImageData(dstImg, 0, 0);

    const glowCanvas = getScratchCanvas('neon-edge-glow');
    if (glowCanvas.width !== w || glowCanvas.height !== h) {
      glowCanvas.width = w;
      glowCanvas.height = h;
    }
    const gctx = glowCanvas.getContext('2d');
    if (gctx) {
      gctx.clearRect(0, 0, w, h);
      gctx.save();
      gctx.filter = `blur(${(2.5 + intensity * 4.5).toFixed(1)}px)`;
      gctx.drawImage(edgeCanvas, 0, 0, w, h);
      gctx.restore();

      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = Math.min(0.95, (0.35 + intensity * 0.6) * opacity);
      ctx.drawImage(glowCanvas, 0, 0, canvasWidth, canvasHeight);
      ctx.globalAlpha = Math.min(0.85, (0.25 + intensity * 0.55) * opacity);
      ctx.drawImage(edgeCanvas, 0, 0, canvasWidth, canvasHeight);
      ctx.restore();
    }
  } catch {
    // ignore cross-origin fallback
  }
}

/**
 * 60fps Dreamy Blur Vignette (Focus Pull): keeps center subject razor-sharp
 * while softly blurring and gently darkening the outer edges.
 */
function drawFocusPullPass(
  ctx: CanvasRenderingContext2D,
  snapshot: HTMLCanvasElement,
  canvasWidth: number,
  canvasHeight: number,
  intensity: number,
  opacity: number,
  isExport: boolean
) {
  const maxDim = isExport ? 540 : 380;
  const scale = Math.min(1, maxDim / Math.max(canvasWidth, canvasHeight));
  const w = Math.max(32, Math.round(canvasWidth * scale));
  const h = Math.max(32, Math.round(canvasHeight * scale));

  const blurWork = getScratchCanvas('focus-pull-blur');
  if (blurWork.width !== w || blurWork.height !== h) {
    blurWork.width = w;
    blurWork.height = h;
  }
  const bctx = blurWork.getContext('2d');
  if (!bctx) return;

  bctx.clearRect(0, 0, w, h);
  bctx.save();
  bctx.filter = `blur(${(4 + intensity * 12).toFixed(1)}px)`;
  bctx.drawImage(snapshot, 0, 0, w, h);

  // Punch out crisp center using destination-out radial mask
  bctx.globalCompositeOperation = 'destination-out';
  const cx = w * 0.5;
  const cy = h * 0.48;
  const outerR = Math.hypot(w, h) * 0.54;
  const clearR = outerR * (0.42 - intensity * 0.14);
  const maskGrad = bctx.createRadialGradient(
    cx,
    cy,
    Math.max(4, clearR * 0.55),
    cx,
    cy,
    outerR
  );
  maskGrad.addColorStop(0, 'rgba(0,0,0,1)');
  maskGrad.addColorStop(0.55, 'rgba(0,0,0,0.82)');
  maskGrad.addColorStop(1, 'rgba(0,0,0,0)');
  bctx.fillStyle = maskGrad;
  bctx.fillRect(0, 0, w, h);
  bctx.restore();

  ctx.save();
  ctx.globalAlpha = Math.min(0.95, (0.45 + intensity * 0.52) * opacity);
  ctx.drawImage(blurWork, 0, 0, canvasWidth, canvasHeight);

  // Subtle darkening outer vignette to frame the subject
  const vCx = canvasWidth * 0.5;
  const vCy = canvasHeight * 0.48;
  const vOuter = safeRad(Math.hypot(canvasWidth, canvasHeight) * 0.56, 2);
  const vGrad = ctx.createRadialGradient(
    vCx,
    vCy,
    Math.max(0.5, vOuter * 0.36),
    vCx,
    vCy,
    vOuter
  );
  vGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vGrad.addColorStop(
    1,
    `rgba(5, 7, 12, ${(0.45 * intensity * opacity).toFixed(3)})`
  );
  ctx.globalAlpha = 1;
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);
  ctx.restore();
}

function drawStudioAndCinemaVfx(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  effectItems: TimelineEffectItem[],
  currentTime: number,
  beatTimes: number[],
  isExport: boolean
) {
  if (canvasWidth <= 0 || canvasHeight <= 0 || !Number.isFinite(currentTime)) {
    return;
  }
  const scaleFactor = Math.max(0.15, Math.min(canvasWidth, canvasHeight) / 720);

  for (const ef of effectItems) {
    if (ef.category !== 'studio' && ef.category !== 'cinema') continue;
    if (currentTime < ef.startTime || currentTime > ef.endTime) continue;

    const intensity = clampFinite(ef.intensity, 0, 1, 0.5);
    const dur = Math.max(0.1, finiteNum(ef.endTime - ef.startTime, 0.1));
    const localTime = Math.max(0, currentTime - ef.startTime);
    const opacity =
      clampFinite(ef.opacity, 0, 1, 1) * continuousFadeEnvelope(localTime, dur);
    if (intensity <= 0.01 || opacity <= 0.01) continue;

    ctx.save();
    try {
      resetCanvas2DState(ctx);
    if (ef.type === 'halation') {
      const snapshot = drawSnapshotOfCanvas(ctx, canvasWidth, canvasHeight);
      if (snapshot) {
        drawHalationPass(
          ctx,
          snapshot,
          canvasWidth,
          canvasHeight,
          intensity,
          opacity,
          isExport
        );
      }
      continue;
    }

    if (ef.type === 'neon-edge') {
      const snapshot = drawSnapshotOfCanvas(ctx, canvasWidth, canvasHeight);
      if (snapshot) {
        drawNeonEdgePass(
          ctx,
          snapshot,
          canvasWidth,
          canvasHeight,
          intensity,
          opacity,
          localTime,
          isExport
        );
      }
      continue;
    }

    if (ef.type === 'golden-hour') {
      const snapshot = drawSnapshotOfCanvas(ctx, canvasWidth, canvasHeight);
      if (snapshot) {
        ctx.save();
        ctx.globalAlpha = opacity;
        ctx.filter = `brightness(${100 + Math.round(intensity * 10)}%) saturate(${100 + Math.round(intensity * 32)}%) sepia(${Math.round(intensity * 24)}%) hue-rotate(${(-intensity * 5).toFixed(1)}deg)`;
        ctx.drawImage(snapshot, 0, 0, canvasWidth, canvasHeight);
        ctx.restore();
      }
      ctx.save();
      ctx.globalCompositeOperation = 'soft-light';
      const warmWash = ctx.createLinearGradient(0, 0, canvasWidth, canvasHeight);
      warmWash.addColorStop(
        0,
        `rgba(251, 191, 36, ${(0.34 * intensity * opacity).toFixed(3)})`
      );
      warmWash.addColorStop(
        1,
        `rgba(217, 119, 6, ${(0.24 * intensity * opacity).toFixed(3)})`
      );
      ctx.fillStyle = warmWash;
      ctx.fillRect(0, 0, canvasWidth, canvasHeight);

      // Soft sunlight upper-corner warmth
      ctx.globalCompositeOperation = 'screen';
      const sunR = Math.hypot(canvasWidth, canvasHeight) * 0.65;
      const sunGrad = ctx.createRadialGradient(
        canvasWidth * 0.12,
        canvasHeight * 0.1,
        0,
        canvasWidth * 0.12,
        canvasHeight * 0.1,
        sunR
      );
      sunGrad.addColorStop(
        0,
        `rgba(255, 232, 168, ${(0.26 * intensity * opacity).toFixed(3)})`
      );
      sunGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = sunGrad;
      ctx.fillRect(0, 0, canvasWidth, canvasHeight);
      ctx.restore();
      continue;
    }

    if (ef.type === 'bokeh-particles') {
      const count = Math.round(14 + intensity * 26);
      const baseSeed = hashSeed(ef.id);
      const colors = [
        '253, 224, 71', // warm gold
        '251, 191, 36', // amber
        '244, 114, 182', // soft rose
        '125, 211, 252', // dreamy sky
        '255, 247, 220', // champagne
      ];
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < count; i++) {
        const r1 = seededRand(baseSeed + i * 7 + 1);
        const r2 = seededRand(baseSeed + i * 7 + 2);
        const r3 = seededRand(baseSeed + i * 7 + 3);
        const r4 = seededRand(baseSeed + i * 7 + 4);

        const depth = 0.4 + r3 * 0.6;
        const speedY = (14 + depth * 28) * scaleFactor;
        const spanH = canvasHeight + 120 * scaleFactor;
        const x =
          (r1 * canvasWidth +
            Math.sin(localTime * (0.45 + r2 * 0.7) + i) * 38 * scaleFactor +
            canvasWidth) %
          canvasWidth;
        const y =
          (((r2 * spanH - localTime * speedY) % spanH) + spanH) % spanH -
          60 * scaleFactor;
        const radius =
          (14 + depth * 36) * scaleFactor * (0.7 + intensity * 0.45);
        const twinkle = 0.6 + 0.4 * Math.sin(localTime * (1.2 + r4 * 1.8) + i);
        const alpha = Math.min(
          0.62,
          (0.16 + depth * 0.24) * twinkle * (0.4 + intensity * 0.6) * opacity
        );
        const rgb = colors[i % colors.length];

        const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
        grad.addColorStop(0, `rgba(${rgb}, ${(alpha * 0.55).toFixed(3)})`);
        grad.addColorStop(0.68, `rgba(${rgb}, ${(alpha * 0.88).toFixed(3)})`);
        grad.addColorStop(0.92, `rgba(${rgb}, ${(alpha * 0.35).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${rgb}, 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      continue;
    }

    if (ef.type === 'focus-pull') {
      const snapshot = drawSnapshotOfCanvas(ctx, canvasWidth, canvasHeight);
      if (snapshot) {
        drawFocusPullPass(
          ctx,
          snapshot,
          canvasWidth,
          canvasHeight,
          intensity,
          opacity,
          isExport
        );
      }
      continue;
    }

    if (ef.type === 'disco') {
      drawDiscoFx(
        ctx,
        canvasWidth,
        canvasHeight,
        currentTime,
        localTime,
        intensity,
        opacity,
        beatTimes
      );
      continue;
    }

    if (ef.type === 'letterbox') {
      const barH = Math.round(canvasHeight * (0.04 + intensity * 0.13));
      ctx.save();
      ctx.fillStyle = `rgba(0, 0, 0, ${opacity.toFixed(3)})`;
      ctx.fillRect(0, 0, canvasWidth, barH);
      ctx.fillRect(0, canvasHeight - barH, canvasWidth, barH);
      ctx.restore();
      continue;
    }

    if (ef.type === 'film-grain') {
      const grainCanvas = getScratchCanvas('film-grain-tex');
      const gw = Math.max(96, Math.round(canvasWidth * 0.25));
      const gh = Math.max(96, Math.round(canvasHeight * 0.25));
      if (grainCanvas.width !== gw || grainCanvas.height !== gh) {
        grainCanvas.width = gw;
        grainCanvas.height = gh;
      }
      const gctx = grainCanvas.getContext('2d');
      if (gctx) {
        const img = gctx.createImageData(gw, gh);
        const buf = img.data;
        let seed = (Math.floor(currentTime * 24) * 2654435761) >>> 0 || 1337;
        for (let i = 0; i < buf.length; i += 4) {
          seed = (seed * 1664525 + 1013904223) >>> 0;
          const v = (seed >>> 24) & 0xff;
          buf[i] = v;
          buf[i + 1] = v;
          buf[i + 2] = v;
          buf[i + 3] = 255;
        }
        gctx.putImageData(img, 0, 0);

        ctx.save();
        ctx.globalCompositeOperation = 'overlay';
        ctx.globalAlpha = Math.min(0.48, (0.14 + intensity * 0.34) * opacity);
        ctx.drawImage(grainCanvas, 0, 0, canvasWidth, canvasHeight);
        ctx.restore();
      }
      continue;
    }

    if (ef.type === 'lens-flare') {
      const fx =
        canvasWidth * (0.22 + 0.56 * (0.5 + 0.5 * Math.sin(localTime * 0.55)));
      const fy = canvasHeight * (0.2 + 0.1 * Math.cos(localTime * 0.45));
      ctx.save();
      ctx.globalCompositeOperation = 'screen';

      const rMain =
        Math.hypot(canvasWidth, canvasHeight) * (0.2 + intensity * 0.18);
      const gOrb = ctx.createRadialGradient(fx, fy, 0, fx, fy, rMain);
      gOrb.addColorStop(
        0,
        `rgba(255, 250, 235, ${(0.65 * intensity * opacity).toFixed(3)})`
      );
      gOrb.addColorStop(
        0.25,
        `rgba(253, 186, 116, ${(0.36 * intensity * opacity).toFixed(3)})`
      );
      gOrb.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = gOrb;
      ctx.fillRect(0, 0, canvasWidth, canvasHeight);

      const streakH = (8 + intensity * 14) * scaleFactor;
      const gStreak = ctx.createLinearGradient(0, fy, canvasWidth, fy);
      gStreak.addColorStop(0, 'rgba(56, 189, 248, 0)');
      gStreak.addColorStop(
        0.5,
        `rgba(125, 211, 252, ${(0.45 * intensity * opacity).toFixed(3)})`
      );
      gStreak.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = gStreak;
      ctx.fillRect(0, fy - streakH / 2, canvasWidth, streakH);

      const cx = canvasWidth / 2;
      const cy = canvasHeight / 2;
      for (let k = 1; k <= 3; k++) {
        const t = k * 0.48;
        const bx = cx + (cx - fx) * t;
        const by = cy + (cy - fy) * t;
        const br = (12 + k * 8) * scaleFactor * (0.6 + intensity * 0.5);
        ctx.fillStyle =
          k % 2 === 0
            ? `rgba(251, 146, 60, ${(0.18 * intensity * opacity).toFixed(3)})`
            : `rgba(56, 189, 248, ${(0.16 * intensity * opacity).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      continue;
    }

    if (ef.type === 'light-leak') {
      const lx = canvasWidth * (0.06 + 0.1 * Math.sin(localTime * 0.8));
      const ly = canvasHeight * (0.16 + 0.16 * Math.cos(localTime * 0.65));
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const r1 =
        Math.hypot(canvasWidth, canvasHeight) * (0.4 + intensity * 0.22);
      const grad1 = ctx.createRadialGradient(lx, ly, 0, lx, ly, r1);
      grad1.addColorStop(
        0,
        `rgba(251, 146, 60, ${(0.52 * intensity * opacity).toFixed(3)})`
      );
      grad1.addColorStop(
        0.48,
        `rgba(244, 63, 94, ${(0.24 * intensity * opacity).toFixed(3)})`
      );
      grad1.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad1;
      ctx.fillRect(0, 0, canvasWidth, canvasHeight);
      ctx.restore();
      continue;
    }

    if (ef.type === 'ai-portrait') {
      drawFaceGlowBeautyPass(
        ctx,
        canvasWidth,
        canvasHeight,
        intensity * 90 * opacity
      );
      const snapshot = drawSnapshotOfCanvas(ctx, canvasWidth, canvasHeight);
      if (snapshot) {
        ctx.save();
        ctx.globalAlpha = 0.22 * intensity * opacity;
        ctx.filter = `contrast(${110 + Math.round(intensity * 16)}%) saturate(${105 + Math.round(intensity * 10)}%)`;
        ctx.drawImage(snapshot, 0, 0, canvasWidth, canvasHeight);
        ctx.restore();
      }
    }
    } finally {
      ctx.restore();
      resetCanvas2DState(ctx);
    }
  }
}

function drawWeatherEffects(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  effectItems: TimelineEffectItem[],
  currentTime: number
) {
  if (canvasWidth <= 0 || canvasHeight <= 0 || !Number.isFinite(currentTime)) {
    return;
  }
  const scaleFactor = Math.max(0.15, Math.min(canvasWidth, canvasHeight) / 720);

  for (const ef of effectItems) {
    if (ef.category !== 'weather') continue;
    if (currentTime < ef.startTime || currentTime > ef.endTime) {
      continue;
    }

    const intensity = clampFinite(ef.intensity, 0, 1, 0.5);
    const dur = Math.max(0.1, finiteNum(ef.endTime - ef.startTime, 0.1));
    const localTime = Math.max(0, currentTime - ef.startTime);
    const opacity =
      clampFinite(ef.opacity, 0, 1, 1) * continuousFadeEnvelope(localTime, dur);
    if (intensity <= 0.01 || opacity <= 0.01) continue;
    const baseSeed = hashSeed(ef.id);

    ctx.save();
    try {
      resetCanvas2DState(ctx);
    if (ef.type === 'rain') {
      const count = Math.round(55 + intensity * 145);
      ctx.lineCap = 'round';
      ctx.fillStyle = `rgba(30, 58, 102, ${(0.06 * opacity * intensity).toFixed(3)})`;
      ctx.fillRect(0, 0, canvasWidth, canvasHeight);

      for (let i = 0; i < count; i++) {
        const r1 = seededRand(baseSeed + i * 7 + 1);
        const r2 = seededRand(baseSeed + i * 7 + 2);
        const r3 = seededRand(baseSeed + i * 7 + 3);
        const r4 = seededRand(baseSeed + i * 7 + 4);

        const speedY = (840 + r3 * 640) * scaleFactor * (0.75 + intensity * 0.5);
        const slant = -0.19;
        const ySpan = canvasHeight + 140 * scaleFactor;
        const y = ((r2 * ySpan + localTime * speedY) % ySpan) - 70 * scaleFactor;
        const x = (r1 * canvasWidth + y * slant + canvasWidth * 2) % canvasWidth;

        const streakLen =
          (28 + r4 * 40) * scaleFactor * (0.75 + intensity * 0.45);
        const alpha = Math.min(0.82, (0.28 + r3 * 0.38) * opacity);

        ctx.strokeStyle = `rgba(220, 240, 255, ${alpha.toFixed(3)})`;
        ctx.lineWidth = Math.max(1.1, (1.2 + r4 * 1.4) * scaleFactor);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + streakLen * slant, y + streakLen);
        ctx.stroke();

        if (i % 5 === 0 && y > canvasHeight * 0.85) {
          const splashProgress =
            (y - canvasHeight * 0.85) / (canvasHeight * 0.15);
          const radius = (5 + splashProgress * 14) * scaleFactor;
          ctx.strokeStyle = `rgba(225, 244, 255, ${(alpha * (1 - splashProgress) * 0.65).toFixed(3)})`;
          ctx.lineWidth = Math.max(1, 1.2 * scaleFactor);
          ctx.beginPath();
          ctx.ellipse(
            x,
            canvasHeight * (0.9 + r1 * 0.07),
            radius,
            radius * 0.34,
            0,
            0,
            Math.PI * 2
          );
          ctx.stroke();
        }
      }
    } else if (ef.type === 'snow') {
      const count = Math.round(45 + intensity * 125);
      for (let i = 0; i < count; i++) {
        const r1 = seededRand(baseSeed + i * 11 + 1);
        const r2 = seededRand(baseSeed + i * 11 + 2);
        const r3 = seededRand(baseSeed + i * 11 + 3);
        const r4 = seededRand(baseSeed + i * 11 + 4);

        const depth = 0.35 + r3 * 0.65;
        const speedY =
          (50 + depth * 115) * scaleFactor * (0.65 + intensity * 0.5);
        const swayAmp = (16 + r4 * 26) * scaleFactor;
        const swayFreq = 0.75 + r2 * 1.3;
        const ySpan = canvasHeight + 70 * scaleFactor;
        const y = ((r2 * ySpan + localTime * speedY) % ySpan) - 35 * scaleFactor;
        const x =
          (r1 * canvasWidth +
            Math.sin(localTime * swayFreq + r4 * Math.PI * 2) * swayAmp +
            localTime * 16 * scaleFactor +
            canvasWidth * 2) %
          canvasWidth;

        const radius = (3.2 + depth * 6.4) * scaleFactor;
        const alpha = Math.min(0.9, (0.4 + depth * 0.42) * opacity);

        const grad = ctx.createRadialGradient(x, y, 0, x, y, radius * 1.6);
        grad.addColorStop(0, `rgba(255, 255, 255, ${alpha.toFixed(3)})`);
        grad.addColorStop(
          0.42,
          `rgba(240, 248, 255, ${(alpha * 0.75).toFixed(3)})`
        );
        grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, y, radius * 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (ef.type === 'smoke') {
      const count = Math.round(12 + intensity * 18);
      const mistGrad = ctx.createLinearGradient(
        0,
        canvasHeight * 0.45,
        0,
        canvasHeight
      );
      mistGrad.addColorStop(0, 'rgba(203, 213, 225, 0)');
      mistGrad.addColorStop(
        1,
        `rgba(226, 232, 240, ${(0.22 * opacity * intensity).toFixed(3)})`
      );
      ctx.fillStyle = mistGrad;
      ctx.fillRect(0, 0, canvasWidth, canvasHeight);

      for (let i = 0; i < count; i++) {
        const r1 = seededRand(baseSeed + i * 13 + 1);
        const r2 = seededRand(baseSeed + i * 13 + 2);
        const r3 = seededRand(baseSeed + i * 13 + 3);
        const r4 = seededRand(baseSeed + i * 13 + 4);

        const puffRadius =
          (140 + r3 * 210) * scaleFactor * (0.8 + intensity * 0.35);
        const driftX = (20 + r4 * 32) * scaleFactor;
        const driftY = (-10 - r2 * 16) * scaleFactor;
        const spanW = canvasWidth + puffRadius * 2;
        const spanH = canvasHeight * 0.6 + puffRadius * 2;

        const x =
          ((r1 * spanW +
            localTime * driftX +
            Math.sin(localTime * 0.4 + i) * 28) %
            spanW) -
          puffRadius;
        const y =
          canvasHeight * 0.4 +
          ((((r2 * spanH + localTime * driftY) % spanH) + spanH) % spanH -
            puffRadius);

        const breath = 0.75 + 0.25 * Math.sin(localTime * 0.9 + r4 * 6.28);
        const alpha = Math.min(
          0.38,
          (0.14 + r3 * 0.16) * opacity * (0.35 + intensity * 0.65) * breath
        );

        const grad = ctx.createRadialGradient(x, y, 0, x, y, puffRadius);
        grad.addColorStop(0, `rgba(235, 241, 248, ${alpha.toFixed(3)})`);
        grad.addColorStop(
          0.55,
          `rgba(203, 213, 225, ${(alpha * 0.55).toFixed(3)})`
        );
        grad.addColorStop(1, 'rgba(203, 213, 225, 0)');

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, y, safeRad(puffRadius, 1), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    } finally {
      ctx.restore();
      resetCanvas2DState(ctx);
    }
  }
}

function drawClipTransition(params: {
  ctx: CanvasRenderingContext2D;
  canvasWidth: number;
  canvasHeight: number;
  primaryCutout: CanvasImageSource;
  pw: number;
  ph: number;
  primaryClipProgress: number;
  outgoingCutout: CanvasImageSource;
  ow: number;
  oh: number;
  outgoingClipProgress: number;
  transition: ClipTransition;
  transitionProgress: number;
  fitMode: VideoFitMode;
  filters: VideoFilters;
  primaryClipFilters?: VideoFilters;
  outgoingClipFilters?: VideoFilters;
  motionTransform: MotionTransform;
  primaryClipMotion?: MotionTransform;
  outgoingClipMotion?: MotionTransform;
  timedMotion: TimedMotionDelta;
  currentTime: number;
  isExport: boolean;
}) {
  const {
    ctx,
    canvasWidth,
    canvasHeight,
    primaryCutout,
    pw,
    ph,
    primaryClipProgress,
    outgoingCutout,
    ow,
    oh,
    outgoingClipProgress,
    transition,
    transitionProgress,
    fitMode,
    filters,
    primaryClipFilters,
    outgoingClipFilters,
    motionTransform,
    primaryClipMotion,
    outgoingClipMotion,
    timedMotion,
    currentTime,
    isExport,
  } = params;

  const p = Math.min(1, Math.max(0, transitionProgress));
  const easedP = easeInOutQuad(p);
  const effectivePrimaryFilters = primaryClipFilters ?? filters;
  const effectiveOutgoingFilters = outgoingClipFilters ?? filters;
  const effectivePrimaryMotion = primaryClipMotion ?? motionTransform;
  const effectiveOutgoingMotion = outgoingClipMotion ?? motionTransform;

  const drawOut = (customFilters?: VideoFilters) =>
    drawTransformedSingleSource({
      ctx,
      canvasWidth,
      canvasHeight,
      source: outgoingCutout,
      naturalW: ow,
      naturalH: oh,
      fitMode,
      filters: customFilters ?? effectiveOutgoingFilters,
      motionTransform: effectiveOutgoingMotion,
      timedMotion,
      clipProgress: outgoingClipProgress,
      currentTime,
      isExport,
    });

  const drawIn = (customFilters?: VideoFilters) =>
    drawTransformedSingleSource({
      ctx,
      canvasWidth,
      canvasHeight,
      source: primaryCutout,
      naturalW: pw,
      naturalH: ph,
      fitMode,
      filters: customFilters ?? effectivePrimaryFilters,
      motionTransform: effectivePrimaryMotion,
      timedMotion,
      clipProgress: primaryClipProgress,
      currentTime,
      isExport,
    });

  switch (transition.type) {
    case 'crossfade': {
      ctx.save();
      ctx.globalAlpha = 1 - easedP;
      drawOut();
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = easedP;
      drawIn();
      ctx.restore();
      break;
    }
    case 'slide-left': {
      ctx.save();
      ctx.translate(-easedP * canvasWidth, 0);
      drawOut();
      ctx.restore();
      ctx.save();
      ctx.translate((1 - easedP) * canvasWidth, 0);
      drawIn();
      ctx.restore();
      break;
    }
    case 'slide-right': {
      ctx.save();
      ctx.translate(easedP * canvasWidth, 0);
      drawOut();
      ctx.restore();
      ctx.save();
      ctx.translate(-(1 - easedP) * canvasWidth, 0);
      drawIn();
      ctx.restore();
      break;
    }
    case 'slide-up': {
      ctx.save();
      ctx.translate(0, -easedP * canvasHeight);
      drawOut();
      ctx.restore();
      ctx.save();
      ctx.translate(0, (1 - easedP) * canvasHeight);
      drawIn();
      ctx.restore();
      break;
    }
    case 'slide-down': {
      ctx.save();
      ctx.translate(0, easedP * canvasHeight);
      drawOut();
      ctx.restore();
      ctx.save();
      ctx.translate(0, -(1 - easedP) * canvasHeight);
      drawIn();
      ctx.restore();
      break;
    }
    case 'wipe': {
      drawOut();
      const wipeX = easedP * canvasWidth;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, wipeX, canvasHeight);
      ctx.clip();
      drawIn();
      ctx.restore();
      // Subtle glowing edge along wipe seam
      ctx.save();
      const seamGrad = ctx.createLinearGradient(
        wipeX - 18,
        0,
        wipeX + 4,
        0
      );
      seamGrad.addColorStop(0, 'rgba(255,255,255,0)');
      seamGrad.addColorStop(0.85, 'rgba(255,255,255,0.45)');
      seamGrad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = seamGrad;
      ctx.fillRect(wipeX - 18, 0, 22, canvasHeight);
      ctx.restore();
      break;
    }
    case 'wipe-left': {
      drawOut();
      const wipeStartX = (1 - easedP) * canvasWidth;
      ctx.save();
      ctx.beginPath();
      ctx.rect(wipeStartX, 0, canvasWidth - wipeStartX, canvasHeight);
      ctx.clip();
      drawIn();
      ctx.restore();
      ctx.save();
      const seamGradL = ctx.createLinearGradient(
        wipeStartX - 4,
        0,
        wipeStartX + 18,
        0
      );
      seamGradL.addColorStop(0, 'rgba(255,255,255,0)');
      seamGradL.addColorStop(0.15, 'rgba(255,255,255,0.45)');
      seamGradL.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = seamGradL;
      ctx.fillRect(wipeStartX - 4, 0, 22, canvasHeight);
      ctx.restore();
      break;
    }
    case 'zoom': {
      const outScale = 1 + 0.45 * easedP;
      ctx.save();
      ctx.globalAlpha = 1 - easedP;
      ctx.translate(canvasWidth / 2, canvasHeight / 2);
      ctx.scale(outScale, outScale);
      ctx.translate(-canvasWidth / 2, -canvasHeight / 2);
      drawOut();
      ctx.restore();

      const inScale = 0.72 + 0.28 * easedP;
      ctx.save();
      ctx.globalAlpha = easedP;
      ctx.translate(canvasWidth / 2, canvasHeight / 2);
      ctx.scale(inScale, inScale);
      ctx.translate(-canvasWidth / 2, -canvasHeight / 2);
      drawIn();
      ctx.restore();
      break;
    }
    case 'zoom-out': {
      const outScale = 1 - 0.35 * easedP;
      ctx.save();
      ctx.globalAlpha = 1 - easedP;
      ctx.translate(canvasWidth / 2, canvasHeight / 2);
      ctx.scale(outScale, outScale);
      ctx.translate(-canvasWidth / 2, -canvasHeight / 2);
      drawOut();
      ctx.restore();

      const inScale = 1.38 - 0.38 * easedP;
      ctx.save();
      ctx.globalAlpha = easedP;
      ctx.translate(canvasWidth / 2, canvasHeight / 2);
      ctx.scale(inScale, inScale);
      ctx.translate(-canvasWidth / 2, -canvasHeight / 2);
      drawIn();
      ctx.restore();
      break;
    }
    case 'glitch': {
      if (p < 0.5) drawOut();
      else drawIn();
      const peak = 1 - Math.abs(p - 0.5) * 2;
      const snap = drawSnapshotOfCanvas(
        ctx,
        canvasWidth,
        canvasHeight,
        'transition-glitch-snap'
      );
      if (snap) {
        drawGlitchOverlayPass(
          ctx,
          snap,
          canvasWidth,
          canvasHeight,
          currentTime,
          0.35 + peak * 0.65,
          0.95
        );
      }
      break;
    }
    case 'flash-white':
    case 'flash-black': {
      if (p < 0.5) drawOut();
      else drawIn();
      const flashAlpha = Math.pow(1 - Math.abs(p - 0.5) * 2, 0.7);
      ctx.save();
      ctx.fillStyle =
        transition.type === 'flash-white'
          ? `rgba(255, 255, 255, ${flashAlpha.toFixed(3)})`
          : `rgba(0, 0, 0, ${flashAlpha.toFixed(3)})`;
      ctx.fillRect(0, 0, canvasWidth, canvasHeight);
      ctx.restore();
      break;
    }
    case 'spin': {
      const blurPeak = Math.max(0, 1 - Math.abs(p - 0.5) * 2);
      const blurPx = Number((blurPeak * 10).toFixed(1));
      if (p < 0.5) {
        const half = p * 2;
        const rot = half * 0.72;
        const sc = 1 + half * 0.45;
        ctx.save();
        ctx.globalAlpha = 1 - half * 0.85;
        ctx.translate(canvasWidth / 2, canvasHeight / 2);
        ctx.rotate(rot);
        ctx.scale(sc, sc);
        ctx.translate(-canvasWidth / 2, -canvasHeight / 2);
        drawOut({
          ...effectiveOutgoingFilters,
          blur: Math.max(effectiveOutgoingFilters.blur, blurPx),
        });
        ctx.restore();
      } else {
        const half = (p - 0.5) * 2;
        const rot = -(1 - half) * 0.72;
        const sc = 1.45 - half * 0.45;
        ctx.save();
        ctx.globalAlpha = 0.15 + half * 0.85;
        ctx.translate(canvasWidth / 2, canvasHeight / 2);
        ctx.rotate(rot);
        ctx.scale(sc, sc);
        ctx.translate(-canvasWidth / 2, -canvasHeight / 2);
        drawIn({
          ...effectivePrimaryFilters,
          blur: Math.max(effectivePrimaryFilters.blur, blurPx),
        });
        ctx.restore();
      }
      break;
    }
    case 'blur': {
      const peak = 1 - Math.abs(p - 0.5) * 2;
      const blurPx = Number((peak * 18).toFixed(1));
      ctx.save();
      ctx.globalAlpha = 1 - easedP;
      drawOut({
        ...effectiveOutgoingFilters,
        blur: Math.max(effectiveOutgoingFilters.blur, blurPx),
      });
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = easedP;
      drawIn({
        ...effectivePrimaryFilters,
        blur: Math.max(effectivePrimaryFilters.blur, blurPx),
      });
      ctx.restore();
      break;
    }
    case 'cube-3d': {
      const splitX = (1 - easedP) * canvasWidth;
      const outFace = getScratchCanvas('cube-out');
      const inFace = getScratchCanvas('cube-in');
      const pxScale =
        canvasWidth > 0 ? Math.max(1, ctx.canvas.width / canvasWidth) : 1;
      const faceW = Math.max(2, Math.round(canvasWidth * pxScale));
      const faceH = Math.max(2, Math.round(canvasHeight * pxScale));
      if (outFace.width !== faceW || outFace.height !== faceH) {
        outFace.width = faceW;
        outFace.height = faceH;
      }
      if (inFace.width !== faceW || inFace.height !== faceH) {
        inFace.width = faceW;
        inFace.height = faceH;
      }
      const octx = outFace.getContext('2d');
      const ictx = inFace.getContext('2d');
      if (octx && ictx) {
        octx.setTransform(pxScale, 0, 0, pxScale, 0, 0);
        ictx.setTransform(pxScale, 0, 0, pxScale, 0, 0);
        octx.imageSmoothingEnabled = true;
        octx.imageSmoothingQuality = 'high';
        ictx.imageSmoothingEnabled = true;
        ictx.imageSmoothingQuality = 'high';
        octx.clearRect(0, 0, canvasWidth, canvasHeight);
        ictx.clearRect(0, 0, canvasWidth, canvasHeight);
        drawTransformedSingleSource({
          ctx: octx,
          canvasWidth,
          canvasHeight,
          source: outgoingCutout,
          naturalW: ow,
          naturalH: oh,
          fitMode,
          filters: effectiveOutgoingFilters,
          motionTransform: effectiveOutgoingMotion,
          timedMotion,
          clipProgress: outgoingClipProgress,
          currentTime,
          isExport,
        });
        drawTransformedSingleSource({
          ctx: ictx,
          canvasWidth,
          canvasHeight,
          source: primaryCutout,
          naturalW: pw,
          naturalH: ph,
          fitMode,
          filters: effectivePrimaryFilters,
          motionTransform: effectivePrimaryMotion,
          timedMotion,
          clipProgress: primaryClipProgress,
          currentTime,
          isExport,
        });

        // Draw outgoing squished face on left [0..splitX]
        if (splitX > 1) {
          ctx.save();
          ctx.drawImage(outFace, 0, 0, faceW, faceH, 0, 0, splitX, canvasHeight);
          ctx.fillStyle = `rgba(0, 0, 0, ${(easedP * 0.52).toFixed(3)})`;
          ctx.fillRect(0, 0, splitX, canvasHeight);
          ctx.restore();
        }
        // Draw incoming expanding face on right [splitX..canvasWidth]
        const inW = canvasWidth - splitX;
        if (inW > 1) {
          ctx.save();
          ctx.drawImage(
            inFace,
            0,
            0,
            faceW,
            faceH,
            splitX,
            0,
            inW,
            canvasHeight
          );
          ctx.fillStyle = `rgba(0, 0, 0, ${((1 - easedP) * 0.52).toFixed(3)})`;
          ctx.fillRect(splitX, 0, inW, canvasHeight);
          ctx.restore();
        }
        // Crisp vertical 3D cube seam highlight
        ctx.save();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
        ctx.fillRect(splitX - 1, 0, 2, canvasHeight);
        ctx.restore();
      } else {
        drawIn();
      }
      break;
    }
    default:
      drawIn();
  }
}

interface AnimationEval {
  alphaMult: number;
  scaleMult: number;
  scaleXMult: number;
  scaleYMult: number;
  rotateDeg: number;
  offsetX: number;
  offsetY: number;
  revealFrac: number; // used by typewriter & wipe-reveal
  extrude3D: boolean;
  neonGlowIntensity: number; // 0..1
  glitchOffset: number; // px horizontal RGB split
  karaokeProgress: number; // -1 when inactive, 0..1 highlight sweep
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function evaluateOverlayAnimation(
  anim: OverlayAnimationPreset | undefined,
  currentTime: number,
  startTime: number,
  endTime: number,
  scaleFactor: number,
  animationSpeed = 1
): AnimationEval {
  const result: AnimationEval = {
    alphaMult: 1,
    scaleMult: 1,
    scaleXMult: 1,
    scaleYMult: 1,
    rotateDeg: 0,
    offsetX: 0,
    offsetY: 0,
    revealFrac: 1,
    extrude3D: anim === '3d-extrude',
    neonGlowIntensity: 0,
    glitchOffset: 0,
    karaokeProgress: -1,
  };
  if (!anim || anim === 'none') return result;

  const speed = Math.max(0.4, Math.min(3.0, animationSpeed));
  const dur = Math.max(0.25, endTime - startTime);
  const elapsed = Math.max(0, currentTime - startTime);
  const remaining = Math.max(0, endTime - currentTime);
  const loopT = elapsed * speed;
  const inDur = Math.min(dur * 0.48, 0.58 / speed);
  const outDur = Math.min(dur * 0.3, 0.42 / speed);

  const pIn = inDur > 0 ? Math.min(1, elapsed / inDur) : 1;
  const pOut = outDur > 0 ? Math.min(1, remaining / outDur) : 1;

  if (anim === 'fade') {
    result.alphaMult = Math.min(pIn, pOut);
  } else if (anim === 'pop') {
    const popScale =
      pIn < 0.7
        ? 0.22 + (pIn / 0.7) * 0.94
        : 1.16 - ((pIn - 0.7) / 0.3) * 0.16;
    result.scaleMult = popScale * (0.75 + 0.25 * pOut);
    result.alphaMult = Math.min(1, pIn * 2.5) * pOut;
  } else if (anim === 'slide-up') {
    const eIn = easeOutCubic(pIn);
    result.offsetY = (1 - eIn) * 62 * scaleFactor - (1 - pOut) * 28 * scaleFactor;
    result.alphaMult = Math.min(pIn * 1.4, pOut);
  } else if (anim === 'slide-down') {
    const eIn = easeOutCubic(pIn);
    result.offsetY = (1 - eIn) * -62 * scaleFactor + (1 - pOut) * 28 * scaleFactor;
    result.alphaMult = Math.min(pIn * 1.4, pOut);
  } else if (anim === 'slide-left') {
    const eIn = easeOutCubic(pIn);
    result.offsetX = (1 - eIn) * 95 * scaleFactor - (1 - pOut) * 45 * scaleFactor;
    result.alphaMult = Math.min(pIn * 1.5, pOut);
  } else if (anim === 'slide-right') {
    const eIn = easeOutCubic(pIn);
    result.offsetX = (1 - eIn) * -95 * scaleFactor + (1 - pOut) * 45 * scaleFactor;
    result.alphaMult = Math.min(pIn * 1.5, pOut);
  } else if (anim === 'zoom-in') {
    const eIn = easeOutCubic(pIn);
    const slowGrow = 1 + 0.08 * Math.min(1, (elapsed * speed) / dur);
    result.scaleMult = (0.35 + 0.65 * eIn) * slowGrow;
    result.alphaMult = Math.min(1, pIn * 1.8) * pOut;
  } else if (anim === 'zoom-out') {
    const eIn = easeOutCubic(pIn);
    result.scaleMult = 1.85 - 0.85 * eIn;
    result.alphaMult = Math.min(1, pIn * 1.8) * pOut;
  } else if (anim === 'bounce') {
    const bounceIn =
      pIn < 1
        ? 1 - Math.abs(Math.cos(pIn * Math.PI * 2.2)) * (1 - pIn)
        : 1;
    result.offsetY =
      (1 - bounceIn) * -52 * scaleFactor +
      Math.sin(loopT * 4.5) * 5 * scaleFactor;
    result.scaleMult = 0.85 + bounceIn * 0.15;
    result.alphaMult = Math.min(1, pIn * 2) * pOut;
  } else if (anim === 'elastic-drop') {
    const spring =
      pIn < 1
        ? 1 - Math.exp(-5.2 * pIn) * Math.cos(pIn * Math.PI * 3.5)
        : 1;
    result.offsetY = (1 - spring) * -96 * scaleFactor;
    result.scaleMult = 0.9 + spring * 0.1;
    result.alphaMult = Math.min(1, pIn * 3.0) * pOut;
  } else if (anim === 'rotate-spin') {
    const eIn = easeOutBack(pIn);
    result.rotateDeg = (1 - eIn) * 360;
    result.scaleMult = Math.max(0.25, 0.25 + 0.75 * easeOutCubic(pIn));
    result.alphaMult = Math.min(1, pIn * 2.2) * pOut;
  } else if (anim === 'flip-3d') {
    const eIn = easeOutCubic(pIn);
    const angle = (1 - eIn) * Math.PI * 0.5;
    result.scaleXMult = Math.max(0.08, Math.cos(angle));
    result.scaleMult = 0.92 + 0.08 * eIn;
    result.alphaMult = Math.min(1, pIn * 2.0) * pOut;
  } else if (anim === 'wipe-reveal') {
    result.revealFrac = Math.max(0.03, easeOutCubic(pIn));
    result.alphaMult = pOut;
  } else if (anim === 'typewriter') {
    const typeWindow = Math.min(dur * 0.75, Math.max(0.5, (dur * 0.55) / speed));
    result.revealFrac = Math.max(0.08, Math.min(1, elapsed / typeWindow));
    result.alphaMult = pOut;
  } else if (anim === 'pulse-beat') {
    const beat = Math.pow(Math.max(0, Math.sin(loopT * Math.PI * 2.2)), 2);
    result.scaleMult = (1 + 0.11 * beat) * Math.min(1, pIn * 2.5);
    result.alphaMult = Math.min(1, pIn * 2.5) * pOut;
  } else if (anim === 'float-wave') {
    result.offsetY = Math.sin(loopT * 2.8) * 11 * scaleFactor;
    result.rotateDeg = Math.sin(loopT * 2.0) * 2.6;
    result.alphaMult = Math.min(1, pIn * 2.0) * pOut;
  } else if (anim === 'shake-vibrate') {
    result.offsetX = Math.sin(loopT * 38.0) * 4.5 * scaleFactor;
    result.offsetY = Math.cos(loopT * 43.0) * 3.5 * scaleFactor;
    result.rotateDeg = Math.sin(loopT * 29.0) * 2.0;
    result.alphaMult = Math.min(1, pIn * 2.5) * pOut;
  } else if (anim === 'neon-glow') {
    const pulse = 0.45 + 0.55 * Math.sin(loopT * 5.2);
    result.neonGlowIntensity = pulse;
    result.scaleMult = 1 + 0.025 * Math.sin(loopT * 5.2);
    result.alphaMult = Math.min(1, pIn * 2.0) * pOut;
  } else if (anim === 'glitch-flicker') {
    const burst = Math.sin(loopT * 7.3) > 0.35;
    result.glitchOffset = burst
      ? Math.sin(loopT * 61.7) * 8 * scaleFactor
      : 0;
    result.alphaMult =
      (burst && Math.sin(loopT * 83.0) < -0.55 ? 0.45 : 1) *
      Math.min(1, pIn * 2.5) *
      pOut;
  } else if (anim === 'karaoke-highlight') {
    const sweepDur = Math.max(0.35, dur / speed);
    result.karaokeProgress = Math.max(0, Math.min(1, elapsed / sweepDur));
    result.alphaMult = Math.min(1, pIn * 2.5) * pOut;
  } else if (anim === '3d-extrude') {
    const eIn = easeInOutQuad(pIn);
    result.scaleMult = 0.85 + 0.15 * eIn;
    result.alphaMult = Math.min(pIn * 1.5, pOut);
  }

  return result;
}

export function renderEditorFrame(params: {
  ctx: CanvasRenderingContext2D;
  canvasWidth: number;
  canvasHeight: number;
  primarySource: MediaSourceElement | null;
  primaryClipProgress?: number;
  outgoingSource?: MediaSourceElement | null;
  outgoingClipProgress?: number;
  transition?: ClipTransition | null;
  transitionProgress?: number;
  fitMode: VideoFitMode;
  filters: VideoFilters;
  primaryClipFilters?: VideoFilters;
  outgoingClipFilters?: VideoFilters;
  motionTransform: MotionTransform;
  primaryClipMotion?: MotionTransform;
  outgoingClipMotion?: MotionTransform;
  mainBgRemoval: BackgroundRemovalConfig;
  mainBgReplacementEl?: MediaSourceElement | null;
  precomputedMainMask?: HTMLCanvasElement | null;
  effectItems?: TimelineEffectItem[];
  beatTimes?: number[];
  overlayLayers: OverlayLayerItem[];
  overlayElementsMap: Map<string, MediaSourceElement>;
  precomputedOverlayMasks?: Map<string, HTMLCanvasElement | null>;
  textOverlays: TextOverlayItem[];
  currentTime: number;
  selectedOverlayId?: string | null;
  selectedTextId?: string | null;
  showSelectionBox?: boolean;
  isExport?: boolean;
  onMaskUpdated?: () => void;
}): RenderFrameResult {
  const {
    ctx,
    canvasWidth,
    canvasHeight,
    primarySource,
    primaryClipProgress = 0,
    outgoingSource = null,
    outgoingClipProgress = 1,
    transition = null,
    transitionProgress = 0,
    fitMode,
    filters,
    primaryClipFilters,
    outgoingClipFilters,
    motionTransform,
    primaryClipMotion,
    outgoingClipMotion,
    mainBgRemoval,
    mainBgReplacementEl = null,
    precomputedMainMask,
    effectItems = [],
    beatTimes = [],
    overlayLayers,
    overlayElementsMap,
    precomputedOverlayMasks,
    textOverlays,
    currentTime,
    selectedOverlayId = null,
    selectedTextId = null,
    showSelectionBox = false,
    isExport = false,
    onMaskUpdated,
  } = params;

  const effectivePrimaryFilters = primaryClipFilters ?? filters;
  const effectiveOutgoingFilters = outgoingClipFilters ?? filters;
  const effectivePrimaryMotion = primaryClipMotion ?? motionTransform;
  const effectiveOutgoingMotion = outgoingClipMotion ?? motionTransform;

  const textBounds: TextOverlayBounds[] = [];
  const overlayBounds: OverlayLayerBounds[] = [];
  if (canvasWidth <= 0 || canvasHeight <= 0 || !Number.isFinite(currentTime)) {
    return {textBounds, overlayBounds};
  }

  ctx.save();
  try {
    resetCanvas2DState(ctx);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);

    const mainReady = isMediaReady(primarySource);
    const outgoingReady = isMediaReady(outgoingSource);

  // 1. Background Replacement Layer (when Main Video BG removal is enabled)
  if (mainReady && primarySource && mainBgRemoval.mode !== 'none') {
    if (mainBgRemoval.replacementType === 'transparent') {
      if (!isExport) {
        drawSubtleCheckerboard(ctx, canvasWidth, canvasHeight);
      }
    } else if (mainBgRemoval.replacementType === 'solid') {
      ctx.fillStyle = mainBgRemoval.replacementColor || '#111827';
      ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    } else if (mainBgRemoval.replacementType === 'blur') {
      ctx.save();
      ctx.filter = `blur(${Math.max(2, mainBgRemoval.replacementBlur)}px)`;
      const {w: vw, h: vh} = getMediaDims(primarySource);
      drawCover(ctx, primarySource, vw, vh, canvasWidth, canvasHeight);
      ctx.restore();
    } else if (
      (mainBgRemoval.replacementType === 'image' ||
        mainBgRemoval.replacementType === 'video') &&
      isMediaReady(mainBgReplacementEl)
    ) {
      const bgEl = mainBgReplacementEl as MediaSourceElement;
      const {w: bw, h: bh} = getMediaDims(bgEl);
      drawCover(ctx, bgEl, bw, bh, canvasWidth, canvasHeight);
    }
  }

  // 2. Main Video / Freeze Frame Layer (with Precision Zoom, Heartbeat Pulse, Motion, Filters, BG Removal & Pro Transitions)
  const timedMotion = computeTimedMotionDelta(
    effectItems,
    currentTime,
    canvasWidth,
    canvasHeight,
    beatTimes
  );

  if (mainReady && primarySource) {
    ctx.save();
    try {
      resetCanvas2DState(ctx);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';

      const primaryCutout = resolveCutoutSource({
        key: 'main',
        source: primarySource,
        bgRemoval: mainBgRemoval,
        precomputedMask: precomputedMainMask,
        onMaskUpdated,
        maxProcessWidth: isExport ? 1920 : 960,
      });
      const {w: pw, h: ph} = getMediaDims(primarySource);

      if (
        outgoingReady &&
        outgoingSource &&
        transition &&
        transition.type !== 'none'
      ) {
        const {w: ow, h: oh} = getMediaDims(outgoingSource);
        if (fitMode === 'blur-bg' && mainBgRemoval.mode === 'none') {
          drawBlurBackdrop({
            ctx,
            source: outgoingSource,
            srcW: ow,
            srcH: oh,
            canvasWidth,
            canvasHeight,
            rotateDeg: effectiveOutgoingMotion.rotate,
            flipH: effectiveOutgoingMotion.flipH,
            flipV: effectiveOutgoingMotion.flipV,
            alpha: 1 - clampFinite(transitionProgress, 0, 1, 0),
            isExport,
          });
          drawBlurBackdrop({
            ctx,
            source: primarySource,
            srcW: pw,
            srcH: ph,
            canvasWidth,
            canvasHeight,
            rotateDeg: effectivePrimaryMotion.rotate,
            flipH: effectivePrimaryMotion.flipH,
            flipV: effectivePrimaryMotion.flipV,
            alpha: clampFinite(transitionProgress, 0, 1, 0),
            isExport,
          });
        }
        const outgoingCutout =
          mainBgRemoval.mode !== 'none'
            ? resolveCutoutSource({
                key: 'main-outgoing',
                source: outgoingSource,
                bgRemoval: mainBgRemoval,
                onMaskUpdated,
                maxProcessWidth: isExport ? 1920 : 960,
              })
            : outgoingSource;

        drawClipTransition({
          ctx,
          canvasWidth,
          canvasHeight,
          primaryCutout,
          pw,
          ph,
          primaryClipProgress,
          outgoingCutout,
          ow,
          oh,
          outgoingClipProgress,
          transition,
          transitionProgress,
          fitMode,
          filters: effectivePrimaryFilters,
          primaryClipFilters: effectivePrimaryFilters,
          outgoingClipFilters: effectiveOutgoingFilters,
          motionTransform: effectivePrimaryMotion,
          primaryClipMotion: effectivePrimaryMotion,
          outgoingClipMotion: effectiveOutgoingMotion,
          timedMotion,
          currentTime,
          isExport,
        });
      } else {
        if (fitMode === 'blur-bg' && mainBgRemoval.mode === 'none') {
          drawBlurBackdrop({
            ctx,
            source: primarySource,
            srcW: pw,
            srcH: ph,
            canvasWidth,
            canvasHeight,
            rotateDeg: effectivePrimaryMotion.rotate,
            flipH: effectivePrimaryMotion.flipH,
            flipV: effectivePrimaryMotion.flipV,
            alpha: 1,
            isExport,
          });
        }
        drawTransformedSingleSource({
          ctx,
          canvasWidth,
          canvasHeight,
          source: primaryCutout,
          naturalW: pw,
          naturalH: ph,
          fitMode,
          filters: effectivePrimaryFilters,
          motionTransform: effectivePrimaryMotion,
          timedMotion,
          clipProgress: primaryClipProgress,
          currentTime,
          isExport,
        });
      }
    } finally {
      ctx.restore();
      resetCanvas2DState(ctx);
    }
  }

  // 2.2 Non-sticker, non-watermark PIP Overlays
  const scaleFactor = Math.max(0.15, Math.min(canvasWidth, canvasHeight) / 720);

  const drawSingleOverlay = (
    overlay: OverlayLayerItem,
    applyImageOnlyVisualFx: boolean
  ) => {
    const mediaEl =
      overlay.kind === 'sticker' && overlay.stickerKind
        ? getStickerImageElement(overlay.stickerKind, onMaskUpdated)
        : overlayElementsMap.get(overlay.id);
    if (!isMediaReady(mediaEl) || !mediaEl) {
      return;
    }

    const anim = evaluateOverlayAnimation(
      overlay.animation,
      currentTime,
      overlay.startTime,
      overlay.endTime,
      scaleFactor
    );

    const isAnimatedSticker =
      overlay.kind === 'sticker' && overlay.animation !== 'none';
    const stickerElapsed = Math.max(0, currentTime - overlay.startTime);
    const stickerPulse = isAnimatedSticker
      ? 1 + 0.04 * Math.sin(stickerElapsed * 5.0)
      : 1;
    const stickerLocalNudgeX =
      isAnimatedSticker && overlay.stickerKind === 'neon-red-arrow'
        ? Math.sin(stickerElapsed * 6.5) * 6 * scaleFactor
        : 0;
    const stickerLocalNudgeY =
      isAnimatedSticker &&
      (overlay.stickerKind === 'swipe-up' ||
        overlay.stickerKind === 'hand-pointer' ||
        overlay.stickerKind === 'link-in-bio')
        ? Math.sin(stickerElapsed * 6.5) * 5 * scaleFactor
        : 0;

    const swayX = overlay.followMotion ? timedMotion.shakeOffsetX * 0.9 : 0;
    const swayY = overlay.followMotion ? timedMotion.shakeOffsetY * 0.9 : 0;

    const isStickerLike =
      overlay.kind === 'sticker' || Boolean(overlay.isCustomSticker);
    const safeRatio = overlay.aspectRatio > 0 ? overlay.aspectRatio : 1;
    let drawW = Math.max(24, overlay.width * canvasWidth);
    let drawH = Math.max(24, drawW / safeRatio);

    if (isStickerLike) {
      const maxFitW = canvasWidth * 0.92;
      const maxFitH = canvasHeight * 0.92;
      if (drawW > maxFitW) {
        drawW = maxFitW;
        drawH = drawW / safeRatio;
      }
      if (drawH > maxFitH) {
        drawH = maxFitH;
        drawW = drawH * safeRatio;
      }
    }

    let clampedBaseX = overlay.x * canvasWidth;
    let clampedBaseY = overlay.y * canvasHeight;
    if (isStickerLike) {
      const padX = Math.min(canvasWidth * 0.48, drawW / 2 + 4 * scaleFactor);
      const padY = Math.min(canvasHeight * 0.48, drawH / 2 + 4 * scaleFactor);
      clampedBaseX = Math.max(padX, Math.min(canvasWidth - padX, clampedBaseX));
      clampedBaseY = Math.max(padY, Math.min(canvasHeight - padY, clampedBaseY));
    }

    const centerX = clampedBaseX + anim.offsetX + swayX;
    const centerY = clampedBaseY + anim.offsetY + swayY;
    const left = centerX - drawW / 2;
    const top = centerY - drawH / 2;

    const preMask = precomputedOverlayMasks?.get(overlay.id);
    const cutout = resolveCutoutSource({
      key: `overlay-${overlay.id}`,
      source: mediaEl,
      bgRemoval: overlay.bgRemoval,
      precomputedMask: preMask,
      onMaskUpdated,
      maxProcessWidth: isExport ? 1280 : 720,
    });

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.globalAlpha =
      Math.max(0, Math.min(1, overlay.opacity)) * anim.alphaMult;

    if (anim.extrude3D) {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
      ctx.shadowBlur = 10 * scaleFactor;
      ctx.shadowOffsetX = 6 * scaleFactor;
      ctx.shadowOffsetY = 8 * scaleFactor;
    } else if (isAnimatedSticker && overlay.stickerKind) {
      const sk = overlay.stickerKind;
      if (
        sk === 'yt-subscribe' ||
        sk === 'live-dot' ||
        sk === 'double-tap' ||
        sk === 'neon-red-arrow' ||
        sk === 'glow-circle'
      ) {
        ctx.shadowColor = 'rgba(244, 63, 94, 0.55)';
        ctx.shadowBlur =
          (8 + 5 * (0.5 + 0.5 * Math.sin(stickerElapsed * 5.0))) * scaleFactor;
      } else if (sk === 'viral-fire' || sk === 'highlight-box') {
        ctx.shadowColor = 'rgba(250, 204, 21, 0.5)';
        ctx.shadowBlur =
          (7 + 4 * (0.5 + 0.5 * Math.sin(stickerElapsed * 5.0))) * scaleFactor;
      }
    }

    if (
      (overlay.animation === 'typewriter' ||
        overlay.animation === 'wipe-reveal') &&
      anim.revealFrac < 1
    ) {
      ctx.beginPath();
      ctx.rect(left, top, drawW * anim.revealFrac, drawH);
      ctx.clip();
    }

    const overlaySrcDims = getCanvasSourceDims(cutout, drawW, drawH);

    const overlayRotationRad =
      (((overlay.rotation ?? 0) + anim.rotateDeg) * Math.PI) / 180;

    const borderRadiusPct = !isStickerLike
      ? clampFinite(overlay.borderRadius, 0, 50, 0)
      : 0;
    const cornerRadiusPx =
      borderRadiusPct > 0
        ? (Math.min(drawW, drawH) / 2) * (borderRadiusPct / 50)
        : 0;

    if (applyImageOnlyVisualFx) {
      const ovDur = Math.max(0.1, overlay.endTime - overlay.startTime);
      const ovProg = Math.max(
        0,
        Math.min(1, (currentTime - overlay.startTime) / ovDur)
      );
      let animZoom = 1;
      if (motionTransform.preset === 'zoom-in') {
        animZoom = 1 + 0.28 * ovProg;
      } else if (motionTransform.preset === 'zoom-out') {
        animZoom = 1.28 - 0.28 * ovProg;
      }
      const totalZoom =
        (motionTransform.zoom / 100) *
        animZoom *
        timedMotion.zoomMultiplier *
        anim.scaleMult *
        stickerPulse;
      const panPxX =
        (motionTransform.panX / 100) * (canvasWidth * 0.5) +
        timedMotion.offsetX;
      const panPxY =
        (motionTransform.panY / 100) * (canvasHeight * 0.5) +
        timedMotion.offsetY;
      const rad =
        ((motionTransform.rotate +
          timedMotion.angleDeg +
          (overlay.rotation ?? 0) +
          anim.rotateDeg) *
          Math.PI) /
        180;
      const sx = totalZoom * anim.scaleXMult * (motionTransform.flipH ? -1 : 1);
      const sy = totalZoom * anim.scaleYMult * (motionTransform.flipV ? -1 : 1);
      ctx.translate(centerX + panPxX, centerY + panPxY);
      if (rad !== 0) ctx.rotate(rad);
      if (stickerLocalNudgeX !== 0 || stickerLocalNudgeY !== 0) {
        ctx.translate(stickerLocalNudgeX, stickerLocalNudgeY);
      }
      ctx.scale(sx, sy);
      ctx.filter = buildCanvasFilterString(filters);
      if (cornerRadiusPx > 0.5) {
        drawRoundedRect(ctx, -drawW / 2, -drawH / 2, drawW, drawH, cornerRadiusPx);
        ctx.clip();
      }
      if (isStickerLike) {
        ctx.drawImage(cutout, -drawW / 2, -drawH / 2, drawW, drawH);
      } else {
        ctx.drawImage(
          cutout,
          0,
          0,
          overlaySrcDims.w,
          overlaySrcDims.h,
          -drawW / 2,
          -drawH / 2,
          drawW,
          drawH
        );
      }
    } else {
      ctx.translate(centerX, centerY);
      if (overlayRotationRad !== 0) ctx.rotate(overlayRotationRad);
      if (stickerLocalNudgeX !== 0 || stickerLocalNudgeY !== 0) {
        ctx.translate(stickerLocalNudgeX, stickerLocalNudgeY);
      }
      ctx.scale(
        anim.scaleMult * anim.scaleXMult * stickerPulse,
        anim.scaleMult * anim.scaleYMult * stickerPulse
      );
      if (cornerRadiusPx > 0.5) {
        drawRoundedRect(ctx, -drawW / 2, -drawH / 2, drawW, drawH, cornerRadiusPx);
        ctx.clip();
      }
      if (isStickerLike) {
        ctx.drawImage(cutout, -drawW / 2, -drawH / 2, drawW, drawH);
      } else {
        ctx.drawImage(
          cutout,
          0,
          0,
          overlaySrcDims.w,
          overlaySrcDims.h,
          -drawW / 2,
          -drawH / 2,
          drawW,
          drawH
        );
      }
    }
    ctx.restore();

    const handleSize = Math.max(12, Math.round(14 * scaleFactor));
    const cosR = Math.cos(overlayRotationRad);
    const sinR = Math.sin(overlayRotationRad);
    const rotatedHandleX =
      centerX + (drawW / 2) * cosR - (drawH / 2) * sinR;
    const rotatedHandleY =
      centerY + (drawW / 2) * sinR + (drawH / 2) * cosR;

    if (showSelectionBox && overlay.id === selectedOverlayId) {
      ctx.save();
      ctx.translate(centerX, centerY);
      if (overlayRotationRad !== 0) ctx.rotate(overlayRotationRad);
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = Math.max(2, 2 * scaleFactor);
      ctx.setLineDash([6 * scaleFactor, 4 * scaleFactor]);
      ctx.strokeRect(-drawW / 2, -drawH / 2, drawW, drawH);
      ctx.setLineDash([]);

      const hx = drawW / 2 - handleSize / 2;
      const hy = drawH / 2 - handleSize / 2;
      ctx.fillStyle = '#38BDF8';
      ctx.strokeStyle = '#090B0E';
      ctx.lineWidth = Math.max(1.5, 1.5 * scaleFactor);
      ctx.fillRect(hx, hy, handleSize, handleSize);
      ctx.strokeRect(hx, hy, handleSize, handleSize);
      ctx.restore();
    }

    overlayBounds.push({
      id: overlay.id,
      left,
      top,
      width: drawW,
      height: drawH,
      handleX: rotatedHandleX,
      handleY: rotatedHandleY,
      handleSize: handleSize * 1.8,
    });
  };

  let hasActivePipOverlay = false;
  for (const overlay of overlayLayers) {
    const isForegroundBrandOrSticker =
      overlay.kind === 'sticker' ||
      Boolean(overlay.isCustomSticker) ||
      Boolean(overlay.isLogo) ||
      overlay.assetId === 'jit-watermark';
    if (isForegroundBrandOrSticker) {
      continue;
    }
    if (currentTime < overlay.startTime || currentTime > overlay.endTime) {
      continue;
    }
    hasActivePipOverlay = true;
    drawSingleOverlay(overlay, !mainReady);
  }

  // 2.4 Global Color Grading, Vignette, Face Glow & Timed Filter/Glitch/FX34 Transforms
  if (mainReady || hasActivePipOverlay) {
    const gradingFilters = mainReady ? effectivePrimaryFilters : filters;
    ctx.save();
    try {
      resetCanvas2DState(ctx);
      drawColorGradingAndVignette(ctx, canvasWidth, canvasHeight, gradingFilters);
      if (finiteNum(gradingFilters.faceGlow, 0) > 0) {
        drawFaceGlowBeautyPass(ctx, canvasWidth, canvasHeight, gradingFilters.faceGlow);
      }
    } finally {
      ctx.restore();
      resetCanvas2DState(ctx);
    }
  }
  if (effectItems.length > 0) {
    ctx.save();
    try {
      resetCanvas2DState(ctx);
      drawFx34FrameTransforms({
        ctx,
        canvasWidth,
        canvasHeight,
        effectItems,
        currentTime,
        isExport,
        takeSnapshot: (key) =>
          drawSnapshotOfCanvas(ctx, canvasWidth, canvasHeight, key),
      });
    } finally {
      ctx.restore();
      resetCanvas2DState(ctx);
    }

    ctx.save();
    try {
      resetCanvas2DState(ctx);
      drawTimedFilterAndGlitchEffects(
        ctx,
        canvasWidth,
        canvasHeight,
        effectItems,
        currentTime
      );
    } finally {
      ctx.restore();
      resetCanvas2DState(ctx);
    }

    ctx.save();
    try {
      resetCanvas2DState(ctx);
      drawStudioAndCinemaVfx(
        ctx,
        canvasWidth,
        canvasHeight,
        effectItems,
        currentTime,
        beatTimes,
        isExport
      );
    } finally {
      ctx.restore();
      resetCanvas2DState(ctx);
    }
  }

  // 2.6 Weather & FX34 Overlay Particle/Light Effects Track
  if (effectItems.length > 0) {
    ctx.save();
    try {
      resetCanvas2DState(ctx);
      drawWeatherEffects(ctx, canvasWidth, canvasHeight, effectItems, currentTime);
    } finally {
      ctx.restore();
      resetCanvas2DState(ctx);
    }

    ctx.save();
    try {
      resetCanvas2DState(ctx);
      drawFx34OverlayEffects({
        ctx,
        canvasWidth,
        canvasHeight,
        effectItems,
        currentTime,
        beatTimes,
      });
    } finally {
      ctx.restore();
      resetCanvas2DState(ctx);
    }
  }

  // 3. Stickers, Custom Logos & Official JIT Watermark Layers (crisp above VFX & weather)
  for (const overlay of overlayLayers) {
    const isForegroundBrandOrSticker =
      overlay.kind === 'sticker' ||
      Boolean(overlay.isCustomSticker) ||
      Boolean(overlay.isLogo) ||
      overlay.assetId === 'jit-watermark';
    if (!isForegroundBrandOrSticker) {
      continue;
    }
    if (currentTime < overlay.startTime || currentTime > overlay.endTime) {
      continue;
    }
    ctx.save();
    try {
      resetCanvas2DState(ctx);
      drawSingleOverlay(overlay, false);
    } finally {
      ctx.restore();
      resetCanvas2DState(ctx);
    }
  }

  // 4. Animated Text Overlays
  for (const overlay of textOverlays) {
    if (currentTime < overlay.startTime || currentTime > overlay.endTime) {
      continue;
    }
    const content = overlay.text.trim();
    if (!content) continue;

    const anim = evaluateOverlayAnimation(
      overlay.animation,
      currentTime,
      overlay.startTime,
      overlay.endTime,
      scaleFactor,
      overlay.animationSpeed ?? 1
    );

    const displayRaw =
      overlay.animation === 'typewriter' && anim.revealFrac < 1
        ? overlay.text.slice(
            0,
            Math.max(1, Math.ceil(overlay.text.length * anim.revealFrac))
          )
        : overlay.text;

    const scaledFontSize = Math.max(
      8,
      Math.round(overlay.fontSize * scaleFactor)
    );
    const lines = displayRaw.split('\n');
    const lineHeight = scaledFontSize * 1.25;

    ctx.font = buildCanvasTextFont(overlay.fontFamily, scaledFontSize);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    let maxLineWidth = 0;
    for (const line of lines) {
      const metrics = ctx.measureText(line || ' ');
      if (metrics.width > maxLineWidth) {
        maxLineWidth = metrics.width;
      }
    }

    const padX = Math.round(scaledFontSize * 0.55);
    const padY = Math.round(scaledFontSize * 0.35);
    const totalTextHeight = lines.length * lineHeight;
    const boxWidth = maxLineWidth + padX * 2;
    const boxHeight = totalTextHeight + padY * 2;

    const swayX = overlay.followMotion ? timedMotion.shakeOffsetX * 0.9 : 0;
    const swayY = overlay.followMotion ? timedMotion.shakeOffsetY * 0.9 : 0;

    const centerX = overlay.x * canvasWidth + anim.offsetX + swayX;
    const centerY = overlay.y * canvasHeight + anim.offsetY + swayY;
    const boxLeft = centerX - boxWidth / 2;
    const boxTop = centerY - boxHeight / 2;

    const textRotationRad =
      (((overlay.rotation ?? 0) + anim.rotateDeg) * Math.PI) / 180;
    const textOpacity = Math.max(0.1, Math.min(1, overlay.opacity ?? 1));
    const bgOpacity = Math.max(0, Math.min(1, overlay.backgroundOpacity ?? 1));
    const wantShadow = overlay.hasShadow ?? !overlay.hasBackground;
    const wantOutline = Boolean(overlay.hasOutline);

    ctx.save();
    ctx.translate(centerX, centerY);
    if (textRotationRad !== 0) ctx.rotate(textRotationRad);
    ctx.scale(anim.scaleMult * anim.scaleXMult, anim.scaleMult * anim.scaleYMult);
    ctx.translate(-centerX, -centerY);

    if (overlay.animation === 'wipe-reveal' && anim.revealFrac < 1) {
      ctx.beginPath();
      ctx.rect(boxLeft, boxTop, boxWidth * anim.revealFrac, boxHeight);
      ctx.clip();
    }

    if (overlay.hasBackground && bgOpacity > 0) {
      ctx.save();
      ctx.globalAlpha = anim.alphaMult * bgOpacity;
      ctx.fillStyle = overlay.backgroundColor;
      drawRoundedRect(
        ctx,
        boxLeft,
        boxTop,
        boxWidth,
        boxHeight,
        Math.max(6, Math.round(scaledFontSize * 0.25))
      );
      ctx.fill();
      ctx.restore();
    }

    const startY = centerY - ((lines.length - 1) * lineHeight) / 2;

    ctx.globalAlpha = anim.alphaMult * textOpacity;

    if (anim.extrude3D) {
      const depthSteps = 5;
      for (let d = depthSteps; d >= 1; d--) {
        ctx.fillStyle =
          d === depthSteps ? 'rgba(0,0,0,0.6)' : 'rgba(30, 58, 138, 0.85)';
        lines.forEach((line, index) => {
          ctx.fillText(
            line,
            centerX + d * 1.6 * scaleFactor,
            startY + index * lineHeight + d * 1.6 * scaleFactor
          );
        });
      }
    }

    if (anim.glitchOffset !== 0) {
      ctx.save();
      ctx.globalAlpha = anim.alphaMult * textOpacity * 0.72;
      ctx.fillStyle = '#22D3EE';
      lines.forEach((line, index) => {
        ctx.fillText(
          line,
          centerX + anim.glitchOffset,
          startY + index * lineHeight - 1.5 * scaleFactor
        );
      });
      ctx.fillStyle = '#F43F5E';
      lines.forEach((line, index) => {
        ctx.fillText(
          line,
          centerX - anim.glitchOffset,
          startY + index * lineHeight + 1.5 * scaleFactor
        );
      });
      ctx.restore();
    }

    if (anim.neonGlowIntensity > 0) {
      ctx.shadowColor = overlay.color;
      ctx.shadowBlur = (10 + 18 * anim.neonGlowIntensity) * scaleFactor;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
    } else if (wantShadow && !anim.extrude3D) {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.78)';
      ctx.shadowBlur = Math.max(4, scaledFontSize * 0.18);
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = Math.max(2, scaledFontSize * 0.06);
    } else {
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
    }

    if (wantOutline) {
      ctx.strokeStyle = overlay.outlineColor ?? '#000000';
      ctx.lineWidth = Math.max(2.5, scaledFontSize * 0.12);
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      lines.forEach((line, index) => {
        ctx.strokeText(line, centerX, startY + index * lineHeight);
      });
      if (anim.neonGlowIntensity <= 0) {
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
      }
    }

    ctx.fillStyle = overlay.color;
    lines.forEach((line, index) => {
      ctx.fillText(line, centerX, startY + index * lineHeight);
    });

    if (anim.karaokeProgress > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(
        boxLeft,
        boxTop,
        boxWidth * Math.min(1, anim.karaokeProgress),
        boxHeight
      );
      ctx.clip();
      const karaokeTint =
        overlay.color.toUpperCase() === '#FACC15' ? '#38BDF8' : '#FACC15';
      ctx.fillStyle = karaokeTint;
      ctx.shadowColor = karaokeTint;
      ctx.shadowBlur = 6 * scaleFactor;
      lines.forEach((line, index) => {
        ctx.fillText(line, centerX, startY + index * lineHeight);
      });
      ctx.restore();
    }

    ctx.restore();

    const textHandleSize = Math.max(12, Math.round(14 * scaleFactor));
    const selPad = 4;
    const halfBoxW = boxWidth / 2 + selPad;
    const halfBoxH = boxHeight / 2 + selPad;
    const cosTR = Math.cos(textRotationRad);
    const sinTR = Math.sin(textRotationRad);
    const rotatedHandleX = centerX + halfBoxW * cosTR - halfBoxH * sinTR;
    const rotatedHandleY = centerY + halfBoxW * sinTR + halfBoxH * cosTR;

    if (showSelectionBox && overlay.id === selectedTextId) {
      ctx.save();
      ctx.translate(centerX, centerY);
      if (textRotationRad !== 0) ctx.rotate(textRotationRad);
      ctx.strokeStyle = '#3B82F6';
      ctx.lineWidth = Math.max(2, 2 * scaleFactor);
      ctx.setLineDash([6 * scaleFactor, 4 * scaleFactor]);
      ctx.strokeRect(-halfBoxW, -halfBoxH, boxWidth + selPad * 2, boxHeight + selPad * 2);
      ctx.setLineDash([]);

      const hx = halfBoxW - textHandleSize / 2;
      const hy = halfBoxH - textHandleSize / 2;
      ctx.fillStyle = '#3B82F6';
      ctx.strokeStyle = '#090B0E';
      ctx.lineWidth = Math.max(1.5, 1.5 * scaleFactor);
      ctx.fillRect(hx, hy, textHandleSize, textHandleSize);
      ctx.strokeRect(hx, hy, textHandleSize, textHandleSize);
      ctx.restore();
    }

    textBounds.push({
      id: overlay.id,
      left: boxLeft,
      top: boxTop,
      width: boxWidth,
      height: boxHeight,
      handleX: rotatedHandleX,
      handleY: rotatedHandleY,
      handleSize: textHandleSize * 1.9,
    });
  }

  // 5. Full-frame Reveal, Iris, Curtain, Fade & Cinema Ending Overlays
  if (effectItems.length > 0) {
    ctx.save();
    try {
      resetCanvas2DState(ctx);
      drawFx34RevealAndClosures({
        ctx,
        canvasWidth,
        canvasHeight,
        effectItems,
        currentTime,
      });
    } finally {
      ctx.restore();
      resetCanvas2DState(ctx);
    }
  }
  } finally {
    ctx.restore();
    resetCanvas2DState(ctx);
  }
  return {textBounds, overlayBounds};
}

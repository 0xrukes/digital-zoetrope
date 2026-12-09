import { ProcessedStrip, StripLayout } from '../types';

const FRAME_COUNT = 12;
const TARGET_FRAME_SIZE = 256;
const THUMB_FRAME_WIDTH = 44;
const THUMB_FRAME_HEIGHT = 44;

export function detectLayout(width: number, height: number): StripLayout {
  if (height <= 0) return 'grid-4x3';
  const ratio = width / height;
  if (ratio >= 4) return 'horizontal-12x1';
  if (ratio >= 2.2) return 'grid-6x2';
  return 'grid-4x3';
}

function getGridDimensions(layout: StripLayout): { cols: number; rows: number } {
  switch (layout) {
    case 'horizontal-12x1':
      return { cols: 12, rows: 1 };
    case 'grid-6x2':
      return { cols: 6, rows: 2 };
    case 'grid-4x3':
    default:
      return { cols: 4, rows: 3 };
  }
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image source: ${src.slice(0, 64)}`));
    img.src = src;
  });
}

export async function processStripImage(
  id: string,
  sourceUrl: string,
  explicitLayout?: StripLayout,
  cellInset = 0.025
): Promise<ProcessedStrip> {
  const img = await loadImageElement(sourceUrl);
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;

  if (!srcW || !srcH) {
    throw new Error('Loaded image has zero dimensions.');
  }

  const layout = explicitLayout ?? detectLayout(srcW, srcH);
  const { cols, rows } = getGridDimensions(layout);

  const cellW = srcW / cols;
  const cellH = srcH / rows;
  const clampedInset = Math.max(0, Math.min(0.15, cellInset));

  const frames: HTMLCanvasElement[] = [];

  for (let index = 0; index < FRAME_COUNT; index++) {
    const col = index % cols;
    const row = Math.floor(index / cols);

    const insetX = cellW * clampedInset;
    const insetY = cellH * clampedInset;
    const rawSx = col * cellW + insetX;
    const rawSy = row * cellH + insetY;
    const rawSw = Math.max(1, cellW - insetX * 2);
    const rawSh = Math.max(1, cellH - insetY * 2);

    // Center-crop each cell to a clean 1:1 square so 2D and 3D frames stay crisp
    const side = Math.min(rawSw, rawSh);
    const sx = rawSx + (rawSw - side) / 2;
    const sy = rawSy + (rawSh - side) / 2;

    const frameCanvas = document.createElement('canvas');
    frameCanvas.width = TARGET_FRAME_SIZE;
    frameCanvas.height = TARGET_FRAME_SIZE;
    const ctx = frameCanvas.getContext('2d');
    if (!ctx) {
      throw new Error('Failed to acquire 2D canvas context for frame extraction.');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      img,
      sx,
      sy,
      side,
      side,
      0,
      0,
      TARGET_FRAME_SIZE,
      TARGET_FRAME_SIZE
    );
    frames.push(frameCanvas);
  }

  // Build unified 12x1 seamless strip canvas for 3D drum & DIY print kit
  const stripCanvas = document.createElement('canvas');
  stripCanvas.width = TARGET_FRAME_SIZE * FRAME_COUNT;
  stripCanvas.height = TARGET_FRAME_SIZE;
  const stripCtx = stripCanvas.getContext('2d');
  if (!stripCtx) {
    throw new Error('Failed to acquire 2D canvas context for strip synthesis.');
  }

  for (let i = 0; i < FRAME_COUNT; i++) {
    stripCtx.drawImage(frames[i], i * TARGET_FRAME_SIZE, 0);
  }

  // Build compact 12-frame drawer thumbnail
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = THUMB_FRAME_WIDTH * FRAME_COUNT;
  thumbCanvas.height = THUMB_FRAME_HEIGHT;
  const thumbCtx = thumbCanvas.getContext('2d');
  if (!thumbCtx) {
    throw new Error('Failed to acquire 2D canvas context for thumbnail.');
  }

  thumbCtx.imageSmoothingEnabled = true;
  thumbCtx.imageSmoothingQuality = 'high';
  for (let i = 0; i < FRAME_COUNT; i++) {
    thumbCtx.drawImage(
      frames[i],
      0,
      0,
      TARGET_FRAME_SIZE,
      TARGET_FRAME_SIZE,
      i * THUMB_FRAME_WIDTH,
      0,
      THUMB_FRAME_WIDTH,
      THUMB_FRAME_HEIGHT
    );
  }

  return {
    id,
    frames,
    stripCanvas,
    thumbnailDataUrl: thumbCanvas.toDataURL('image/jpeg', 0.88),
    frameSize: TARGET_FRAME_SIZE,
  };
}

/**
 * Packs a processed 12-frame strip back into a borderless 1024×768 (4×3) JPEG sprite sheet
 * so any preset, uploaded, or generated strip can be remixed/edited with Nano Banana 3.
 */
export function packProcessedToGridDataUrl(processed: ProcessedStrip): {
  dataUrl: string;
  mimeType: string;
  base64: string;
} {
  const cols = 4;
  const rows = 3;
  const cell = TARGET_FRAME_SIZE;
  const canvas = document.createElement('canvas');
  canvas.width = cols * cell;
  canvas.height = rows * cell;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to acquire 2D canvas context for grid packing.');
  }

  for (let i = 0; i < FRAME_COUNT; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const frame = processed.frames[i];
    if (frame) {
      ctx.drawImage(frame, col * cell, row * cell, cell, cell);
    }
  }

  const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) {
    throw new Error('Failed to encode packed sprite sheet.');
  }
  return {
    dataUrl,
    mimeType: match[1],
    base64: match[2],
  };
}

export function fileToDataUrl(
  file: File
): Promise<{ dataUrl: string; mimeType: string; base64: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
      if (!match) {
        reject(new Error('Could not parse uploaded image file.'));
        return;
      }
      resolve({
        dataUrl,
        mimeType: match[1],
        base64: match[2],
      });
    };
    reader.onerror = () => reject(new Error('Failed to read uploaded file.'));
    reader.readAsDataURL(file);
  });
}

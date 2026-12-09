import { ProcessedStrip } from '../types';
import { triggerFileDownload } from './download';

interface RgbColor {
  r: number;
  g: number;
  b: number;
}

/**
 * Builds a 256-color palette via median-cut quantization across sampled pixels
 * from all 12 frames so palette colors stay consistent across the entire loop.
 */
function buildMedianCutPalette(samples: RgbColor[]): Uint8Array {
  type Box = RgbColor[];

  const splitBox = (box: Box): [Box, Box] => {
    let minR = 255, maxR = 0;
    let minG = 255, maxG = 0;
    let minB = 255, maxB = 0;
    for (const c of box) {
      if (c.r < minR) minR = c.r;
      if (c.r > maxR) maxR = c.r;
      if (c.g < minG) minG = c.g;
      if (c.g > maxG) maxG = c.g;
      if (c.b < minB) minB = c.b;
      if (c.b > maxB) maxB = c.b;
    }
    const rRange = maxR - minR;
    const gRange = maxG - minG;
    const bRange = maxB - minB;
    if (rRange >= gRange && rRange >= bRange) {
      box.sort((a, b) => a.r - b.r);
    } else if (gRange >= bRange) {
      box.sort((a, b) => a.g - b.g);
    } else {
      box.sort((a, b) => a.b - b.b);
    }
    const mid = Math.floor(box.length / 2);
    return [box.slice(0, mid), box.slice(mid)];
  };

  let boxes: Box[] = [samples.length > 0 ? samples : [{ r: 0, g: 0, b: 0 }]];
  while (boxes.length < 256) {
    let bestIdx = -1;
    let bestLen = 1;
    for (let i = 0; i < boxes.length; i++) {
      if (boxes[i].length > bestLen) {
        bestLen = boxes[i].length;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) break;
    const [a, b] = splitBox(boxes[bestIdx]);
    boxes.splice(bestIdx, 1, a, b);
  }

  const palette = new Uint8Array(256 * 3);
  for (let i = 0; i < 256; i++) {
    const box = boxes[i];
    if (!box || box.length === 0) continue;
    let sr = 0, sg = 0, sb = 0;
    for (const c of box) {
      sr += c.r;
      sg += c.g;
      sb += c.b;
    }
    palette[i * 3] = Math.round(sr / box.length);
    palette[i * 3 + 1] = Math.round(sg / box.length);
    palette[i * 3 + 2] = Math.round(sb / box.length);
  }
  return palette;
}

/**
 * Maps an RGBA pixel buffer to palette indices using a 15-bit RGB555 cache.
 */
function quantizeFramePixels(
  rgba: Uint8ClampedArray,
  palette: Uint8Array,
  lookupCache: Int16Array
): Uint8Array {
  const pixelCount = rgba.length >> 2;
  const indices = new Uint8Array(pixelCount);

  for (let p = 0; p < pixelCount; p++) {
    const off = p << 2;
    const r = rgba[off];
    const g = rgba[off + 1];
    const b = rgba[off + 2];
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);

    let idx = lookupCache[key];
    if (idx === -1) {
      let bestDist = Infinity;
      let bestIdx = 0;
      for (let i = 0; i < 256; i++) {
        const pi = i * 3;
        const dr = r - palette[pi];
        const dg = g - palette[pi + 1];
        const db = b - palette[pi + 2];
        const dist = dr * dr + dg * dg + db * db;
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
          if (dist === 0) break;
        }
      }
      idx = bestIdx;
      lookupCache[key] = idx;
    }
    indices[p] = idx;
  }
  return indices;
}

/**
 * Encodes indexed frame pixels into standards-compliant GIF89a LZW sub-blocks.
 */
function encodeGifLzw(indices: Uint8Array): number[] {
  const minCodeSize = 8;
  const clearCode = 1 << minCodeSize; // 256
  const eoiCode = clearCode + 1; // 257
  const tableCap = 4096;
  const hashSize = 8192;

  const hashKeys = new Int32Array(hashSize);
  const hashVals = new Int16Array(hashSize);

  const resetTable = () => {
    hashKeys.fill(-1);
  };

  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;
  resetTable();

  const outBytes: number[] = [];
  let bitBuf = 0;
  let bitCount = 0;

  const writeBits = (code: number, size: number) => {
    bitBuf |= code << bitCount;
    bitCount += size;
    while (bitCount >= 8) {
      outBytes.push(bitBuf & 0xff);
      bitBuf >>= 8;
      bitCount -= 8;
    }
  };

  writeBits(clearCode, codeSize);

  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const combined = (prefix << 8) | k;
    let slot = ((combined * 2654435761) >>> 19) & (hashSize - 1);
    let found = -1;

    while (hashKeys[slot] !== -1) {
      if (hashKeys[slot] === combined) {
        found = hashVals[slot];
        break;
      }
      slot = (slot + 1) & (hashSize - 1);
    }

    if (found !== -1) {
      prefix = found;
    } else {
      writeBits(prefix, codeSize);
      if (nextCode < tableCap) {
        hashKeys[slot] = combined;
        hashVals[slot] = nextCode++;
        if (nextCode === 1 << codeSize && codeSize < 12) {
          codeSize++;
        }
      } else {
        writeBits(clearCode, codeSize);
        resetTable();
        nextCode = eoiCode + 1;
        codeSize = minCodeSize + 1;
      }
      prefix = k;
    }
  }

  writeBits(prefix, codeSize);
  writeBits(eoiCode, codeSize);
  if (bitCount > 0) {
    outBytes.push(bitBuf & 0xff);
  }

  // Package into 255-byte sub-blocks + terminator
  const blocks: number[] = [minCodeSize];
  for (let offset = 0; offset < outBytes.length; offset += 255) {
    const chunkLen = Math.min(255, outBytes.length - offset);
    blocks.push(chunkLen);
    for (let j = 0; j < chunkLen; j++) {
      blocks.push(outBytes[offset + j]);
    }
  }
  blocks.push(0);
  return blocks;
}

/**
 * Exports the 12-frame loop as an animated GIF89a file using the active FPS and direction.
 */
export async function exportStripGif(
  processed: ProcessedStrip,
  fps: number,
  reversed: boolean,
  slug: string
): Promise<void> {
  const size = processed.frameSize || 256;
  const frameDatas: Uint8ClampedArray[] = [];
  const samples: RgbColor[] = [];

  const orderedFrames = reversed
    ? [...processed.frames].reverse()
    : processed.frames;

  for (const frame of orderedFrames) {
    const ctx = frame.getContext('2d');
    if (!ctx) continue;
    const data = ctx.getImageData(0, 0, size, size).data;
    frameDatas.push(data);
    // Sample every 8th pixel across all 12 frames (~10k samples total)
    for (let p = 0; p < data.length; p += 32) {
      samples.push({ r: data[p], g: data[p + 1], b: data[p + 2] });
    }
  }

  if (frameDatas.length === 0) {
    throw new Error('No frames available to export GIF.');
  }

  const palette = buildMedianCutPalette(samples);
  const lookupCache = new Int16Array(32768).fill(-1);
  const effectiveFps = Math.max(1, fps);
  const delayCs = Math.max(2, Math.round(100 / effectiveFps));

  const bytes: number[] = [];
  const pushU16 = (v: number) => {
    bytes.push(v & 0xff, (v >> 8) & 0xff);
  };
  const pushAscii = (s: string) => {
    for (let i = 0; i < s.length; i++) bytes.push(s.charCodeAt(i));
  };

  // Header + Logical Screen Descriptor (256-color Global Color Table)
  pushAscii('GIF89a');
  pushU16(size);
  pushU16(size);
  bytes.push(0xf7, 0x00, 0x00);

  // Global Color Table
  for (let i = 0; i < palette.length; i++) {
    bytes.push(palette[i]);
  }

  // NETSCAPE2.0 Infinite Loop Extension
  bytes.push(0x21, 0xff, 0x0b);
  pushAscii('NETSCAPE2.0');
  bytes.push(0x03, 0x01, 0x00, 0x00, 0x00);

  for (const rgba of frameDatas) {
    // Graphic Control Extension
    bytes.push(0x21, 0xf9, 0x04, 0x04);
    pushU16(delayCs);
    bytes.push(0x00, 0x00);

    // Image Descriptor
    bytes.push(0x2c);
    pushU16(0);
    pushU16(0);
    pushU16(size);
    pushU16(size);
    bytes.push(0x00);

    // LZW Image Data
    const indices = quantizeFramePixels(rgba, palette, lookupCache);
    const lzwBlocks = encodeGifLzw(indices);
    for (let i = 0; i < lzwBlocks.length; i++) {
      bytes.push(lzwBlocks[i]);
    }
  }

  // GIF Trailer
  bytes.push(0x3b);

  triggerFileDownload(new Uint8Array(bytes), `zoetrope-${slug}.gif`, 'image/gif');
}

export function isWebMExportSupported(): boolean {
  return (
    typeof MediaRecorder !== 'undefined' &&
    typeof HTMLCanvasElement !== 'undefined' &&
    typeof HTMLCanvasElement.prototype.captureStream === 'function' &&
    (MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ||
      MediaRecorder.isTypeSupported('video/webm'))
  );
}

/**
 * Exports 3 seamless loops (minimum ~2.5s) as a 512×512 WebM video via MediaRecorder.
 */
export async function exportStripWebM(
  processed: ProcessedStrip,
  fps: number,
  reversed: boolean,
  slug: string
): Promise<void> {
  if (!isWebMExportSupported()) {
    throw new Error('WebM video export is not supported in this browser.');
  }

  const orderedFrames = reversed
    ? [...processed.frames].reverse()
    : processed.frames;
  if (orderedFrames.length === 0) {
    throw new Error('No frames available to export video.');
  }

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize export canvas.');
  }

  const effectiveFps = Math.max(2, fps);
  const loopCount = Math.max(
    3,
    Math.ceil((2.5 * effectiveFps) / orderedFrames.length)
  );
  const totalFrames = orderedFrames.length * loopCount;
  const frameDurationMs = 1000 / effectiveFps;

  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : 'video/webm';

  const stream = canvas.captureStream(30);
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 4_000_000,
  });
  const chunks: BlobPart[] = [];

  const drawFrame = (idx: number) => {
    const frame = orderedFrames[idx % orderedFrames.length];
    ctx.clearRect(0, 0, 512, 512);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(frame, 0, 0, 512, 512);

    // Subtle edge vignette matching 2D preview
    const grad = ctx.createRadialGradient(256, 256, 170, 256, 256, 360);
    grad.addColorStop(0, 'rgba(8,8,8,0)');
    grad.addColorStop(1, 'rgba(8,8,8,0.45)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
  };

  await new Promise<void>((resolve, reject) => {
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };
    recorder.onerror = () => reject(new Error('MediaRecorder failed during WebM export.'));
    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(chunks, { type: mimeType });
      blob.arrayBuffer().then((buf) => {
        triggerFileDownload(
          new Uint8Array(buf),
          `zoetrope-${slug}.webm`,
          'video/webm'
        );
        resolve();
      }, reject);
    };

    drawFrame(0);
    recorder.start(100);

    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const step = Math.floor(elapsed / frameDurationMs);
      if (step >= totalFrames) {
        recorder.stop();
        return;
      }
      drawFrame(step);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    // Safety cleanup if aborted unexpectedly
    recorder.addEventListener('error', () => cancelAnimationFrame(rafId), {
      once: true,
    });
  });
}

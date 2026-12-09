import * as THREE from 'three';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import { zipSync } from 'fflate';
import {
  buildDrumAssembly,
  buildPedestalAssembly,
  createZoetropeMaterials,
  DRUM_INNER_RADIUS,
  STRIP_BOTTOM_Y,
  STRIP_TOP_Y,
} from './zoetropeGeometry';
import { ProcessedStrip } from '../types';

const STL_SCALE = 54;

export interface PrintKitArtifacts {
  drumStl: Uint8Array;
  baseStl: Uint8Array;
  stripPngBytes: Uint8Array;
  stripPreviewDataUrl: string;
  stripTiledSvg: string;
  diyDrumSvg: string;
  readmeTxt: string;
}

function disposeGroup(group: THREE.Object3D): void {
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
    }
  });
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Builds a print-ready high-resolution animation strip PNG (300 DPI style)
 * with outer trim guides and a right-hand glue overlap tab.
 */
function buildPrintableStripPng(processed: ProcessedStrip, title: string): {
  bytes: Uint8Array;
  dataUrl: string;
} {
  const frameW = 240;
  const frameH = 240;
  const pad = 36;
  const glueTabW = 90;
  const stripW = frameW * 12;

  const canvas = document.createElement('canvas');
  canvas.width = pad * 2 + stripW + glueTabW;
  canvas.height = pad * 2 + frameH + 38;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#faf8f2';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Draw the 12 frames edge-to-edge
  for (let i = 0; i < 12; i++) {
    ctx.drawImage(
      processed.frames[i],
      pad + i * frameW,
      pad,
      frameW,
      frameH
    );
  }

  // Draw glue tab on the right
  const tabX = pad + stripW;
  ctx.fillStyle = '#ece6d6';
  ctx.fillRect(tabX, pad, glueTabW, frameH);
  ctx.strokeStyle = '#8b7748';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 4]);
  ctx.strokeRect(tabX, pad, glueTabW, frameH);
  ctx.setLineDash([]);

  ctx.fillStyle = '#5c4e2d';
  ctx.font = '600 13px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('GLUE TAB', tabX + glueTabW / 2, pad + frameH / 2 + 5);

  // Outer cut border & corner crop ticks
  ctx.strokeStyle = '#222222';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(pad, pad, stripW + glueTabW, frameH);

  // Footer caption
  ctx.fillStyle = '#333333';
  ctx.font = '500 13px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(
    `DIGITAL ZOETROPE — 12-FRAME PRINTABLE STRIP (${title.toUpperCase()}) — CUT ALONG SOLID BORDER, FOLD & GLUE TAB`,
    pad,
    pad + frameH + 24
  );

  const dataUrl = canvas.toDataURL('image/png');
  return {
    bytes: dataUrlToUint8Array(dataUrl),
    dataUrl,
  };
}

function sampleFrameBackgroundHex(frame: HTMLCanvasElement): string {
  const ctx = frame.getContext('2d');
  if (!ctx) return '#111214';
  const w = frame.width;
  const h = frame.height;
  const corners = [
    ctx.getImageData(0, 0, 1, 1).data,
    ctx.getImageData(Math.max(0, w - 1), 0, 1, 1).data,
    ctx.getImageData(0, Math.max(0, h - 1), 1, 1).data,
    ctx.getImageData(Math.max(0, w - 1), Math.max(0, h - 1), 1, 1).data,
  ];
  let r = 0;
  let g = 0;
  let b = 0;
  for (const c of corners) {
    r += c[0];
    g += c[1];
    b += c[2];
  }
  const toHex = (n: number) =>
    Math.round(n / corners.length)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Generates a true 1:1 millimeter tiled SVG sheet (270mm × 190mm, fits A4 & US Letter landscape)
 * matched to the exact inner circumference and height of the exported STL drum.
 */
function buildTiledPrintableStripSvg(
  processed: ProcessedStrip,
  title: string
): string {
  const innerRadiusMm = (DRUM_INNER_RADIUS - 0.012) * STL_SCALE;
  const totalLengthMm = 2 * Math.PI * innerRadiusMm;
  const frameWMm = totalLengthMm / 12;
  const stripHMm = (STRIP_TOP_Y - STRIP_BOTTOM_Y) * STL_SCALE;
  const rowFrames = 4;
  const rowWMm = frameWMm * rowFrames;
  const glueTabWMm = 15;
  const marginX = 18;
  const startY = 30;
  const rowPitchY = 45;
  const safeTitle = title.replace(/[<>&"]/g, '');

  const rowDefs = [
    { startFrame: 0, label: 'FRAMES 1–4', joinLabel: 'JOIN TO FR 5' },
    { startFrame: 4, label: 'FRAMES 5–8', joinLabel: 'JOIN TO FR 9' },
    { startFrame: 8, label: 'FRAMES 9–12', joinLabel: 'JOIN TO FR 1' },
  ];

  const rowsSvg = rowDefs
    .map((row, rowIdx) => {
      const ry = startY + rowIdx * rowPitchY;
      const cellsSvg: string[] = [];

      for (let c = 0; c < rowFrames; c++) {
        const frame = processed.frames[row.startFrame + c];
        if (!frame) continue;
        const cx = marginX + c * frameWMm;
        const bgHex = sampleFrameBackgroundHex(frame);
        const frameDataUrl = frame.toDataURL('image/png');
        cellsSvg.push(
          `<rect x="${cx.toFixed(2)}" y="${ry.toFixed(2)}" width="${frameWMm.toFixed(2)}" height="${stripHMm.toFixed(2)}" fill="${bgHex}" />`,
          `<image href="${frameDataUrl}" x="${cx.toFixed(2)}" y="${ry.toFixed(2)}" width="${frameWMm.toFixed(2)}" height="${stripHMm.toFixed(2)}" preserveAspectRatio="xMidYMid meet" />`
        );
      }

      const tabX = marginX + rowWMm;
      const totalRowW = rowWMm + glueTabWMm;

      return `
  <text x="${marginX}" y="${(ry - 2.2).toFixed(2)}" font-family="system-ui, -apple-system, sans-serif" font-size="3.1" font-weight="600" fill="#444038">${row.label}</text>
  ${cellsSvg.join('\n  ')}
  <rect x="${tabX.toFixed(2)}" y="${ry.toFixed(2)}" width="${glueTabWMm}" height="${stripHMm.toFixed(2)}" fill="#ece6d6" />
  <text x="${(tabX + glueTabWMm / 2).toFixed(2)}" y="${(ry + stripHMm / 2 + 1).toFixed(2)}" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="2.6" font-weight="600" fill="#5c4e2d">${row.joinLabel}</text>
  <line x1="${tabX.toFixed(2)}" y1="${ry.toFixed(2)}" x2="${tabX.toFixed(2)}" y2="${(ry + stripHMm).toFixed(2)}" stroke="#8b7748" stroke-width="0.35" stroke-dasharray="1.5 1.2" />
  <rect x="${marginX}" y="${ry.toFixed(2)}" width="${totalRowW.toFixed(2)}" height="${stripHMm.toFixed(2)}" fill="none" stroke="#181818" stroke-width="0.4" />`;
    })
    .join('\n');

  const rulerY = 172;
  const rulerTicks = [0, 10, 20, 30, 40, 50]
    .map(
      (mm) =>
        `<line x1="${marginX + mm}" y1="${rulerY}" x2="${marginX + mm}" y2="${rulerY + 3.2}" stroke="#1d1b18" stroke-width="0.35" />` +
        `<text x="${marginX + mm}" y="${rulerY + 6.4}" text-anchor="middle" font-family="system-ui, sans-serif" font-size="2.4" fill="#4a463d">${mm}</text>`
    )
    .join('\n  ');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="270mm" height="190mm" viewBox="0 0 270 190">
  <rect width="270" height="190" fill="#faf8f2" />
  <text x="${marginX}" y="12.5" font-family="system-ui, -apple-system, sans-serif" font-size="4.6" font-weight="700" fill="#1d1b18">
    DIGITAL ZOETROPE — 1:1 MM PRINT STRIP (${safeTitle.toUpperCase()})
  </text>
  <text x="${marginX}" y="18.2" font-family="system-ui, -apple-system, sans-serif" font-size="3.1" fill="#5b5446">
    Matched to 3D STL drum inner wall: ${totalLengthMm.toFixed(1)} mm total (${frameWMm.toFixed(1)} mm/frame) × ${stripHMm.toFixed(1)} mm tall. Print at 100% scale on A4 or US Letter landscape.
  </text>
  ${rowsSvg}
  <line x1="${marginX}" y1="${rulerY}" x2="${marginX + 50}" y2="${rulerY}" stroke="#1d1b18" stroke-width="0.45" />
  ${rulerTicks}
  <text x="${marginX + 55}" y="${rulerY + 2.5}" font-family="system-ui, -apple-system, sans-serif" font-size="2.9" font-weight="600" fill="#333029">
    50 mm CALIBRATION BAR — Verify with ruler after printing (100% scale, no fit-to-page)
  </text>
</svg>`;
}

/**
 * Generates an A3/Tabloid printable SVG paper drum template with 12 viewing slits,
 * bottom fold tabs, and assembly instructions.
 */
function buildDiyPaperDrumSvg(title: string): string {
  const width = 1400;
  const height = 520;
  const marginX = 60;
  const marginY = 80;
  const drumW = 1200;
  const drumH = 260;
  const slitW = 16;
  const slitH = 120;
  const step = drumW / 12;

  const slits: string[] = [];
  const tabs: string[] = [];

  for (let i = 0; i < 12; i++) {
    const cx = marginX + i * step + step / 2;
    const sx = cx - slitW / 2;
    const sy = marginY + 18;
    slits.push(
      `<rect x="${sx.toFixed(1)}" y="${sy}" width="${slitW}" height="${slitH}" fill="#ffffff" stroke="#c9a85c" stroke-width="1.5" />`
    );
    const tx = marginX + i * step + 12;
    const tw = step - 24;
    tabs.push(
      `<path d="M ${tx.toFixed(1)} ${marginY + drumH} L ${(tx + 8).toFixed(1)} ${
        marginY + drumH + 34
      } L ${(tx + tw - 8).toFixed(1)} ${marginY + drumH + 34} L ${(tx + tw).toFixed(
        1
      )} ${marginY + drumH}" fill="#1a1a1a" stroke="#c9a85c" stroke-width="1" stroke-dasharray="4 3" />`
    );
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" fill="#f4f0e4" />
  <text x="${marginX}" y="44" font-family="system-ui, -apple-system, sans-serif" font-size="18" font-weight="600" fill="#1d1b18">
    DIGITAL ZOETROPE — DIY PAPER DRUM TEMPLATE (${title.replace(/[<>&]/g, '')})
  </text>
  <text x="${marginX}" y="64" font-family="system-ui, -apple-system, sans-serif" font-size="12" fill="#5b5446">
    Print on heavy black cardstock (or color-print as-is). Cut out the 12 white viewing slits, roll into a cylinder, secure the glue tab, and place your animation strip inside the lower band.
  </text>
  <!-- Main black drum body -->
  <rect x="${marginX}" y="${marginY}" width="${drumW}" height="${drumH}" fill="#141416" stroke="#c9a85c" stroke-width="2" />
  <!-- Brass decorative trim line below slits -->
  <line x1="${marginX}" y1="${marginY + 154}" x2="${marginX + drumW}" y2="${marginY + 154}" stroke="#c9a85c" stroke-width="2.5" />
  <!-- Glue flap on right -->
  <rect x="${marginX + drumW}" y="${marginY}" width="64" height="${drumH}" fill="#2b2924" stroke="#c9a85c" stroke-width="1.5" stroke-dasharray="6 4" />
  <text x="${marginX + drumW + 32}" y="${marginY + drumH / 2}" text-anchor="middle" font-family="sans-serif" font-size="11" fill="#e6cfa0" transform="rotate(-90 ${marginX + drumW + 32} ${marginY + drumH / 2})">GLUE FLAP</text>
  ${slits.join('\n  ')}
  ${tabs.join('\n  ')}
</svg>`;
}

export function generatePrintKitArtifacts(
  processed: ProcessedStrip,
  stripTitle: string
): PrintKitArtifacts {
  const { materials, textures } = createZoetropeMaterials();
  const { drumGroup } = buildDrumAssembly(materials, false);
  const pedestalGroup = buildPedestalAssembly(materials);

  // Scale ~54x so 1.85m model unit becomes ~100mm radius (200mm printable diameter)
  drumGroup.scale.setScalar(STL_SCALE);
  drumGroup.updateMatrixWorld(true);
  pedestalGroup.scale.setScalar(STL_SCALE);
  pedestalGroup.updateMatrixWorld(true);

  const exporter = new STLExporter();
  const drumBuffer = exporter.parse(drumGroup, { binary: true }) as DataView;
  const baseBuffer = exporter.parse(pedestalGroup, { binary: true }) as DataView;

  const drumStl = new Uint8Array(
    drumBuffer.buffer,
    drumBuffer.byteOffset,
    drumBuffer.byteLength
  ).slice();
  const baseStl = new Uint8Array(
    baseBuffer.buffer,
    baseBuffer.byteOffset,
    baseBuffer.byteLength
  ).slice();

  disposeGroup(drumGroup);
  disposeGroup(pedestalGroup);
  Object.values(materials).forEach((m) => m.dispose());
  textures.forEach((t) => t.dispose());

  const { bytes: stripPngBytes, dataUrl: stripPreviewDataUrl } =
    buildPrintableStripPng(processed, stripTitle);

  const stripTiledSvg = buildTiledPrintableStripSvg(processed, stripTitle);
  const diyDrumSvg = buildDiyPaperDrumSvg(stripTitle);

  const totalMm = (2 * Math.PI * (DRUM_INNER_RADIUS - 0.012) * STL_SCALE).toFixed(1);
  const heightMm = ((STRIP_TOP_Y - STRIP_BOTTOM_Y) * STL_SCALE).toFixed(1);

  const readmeTxt = [
    'DIGITAL ZOETROPE — 3D & DIY PRINT KIT',
    '=====================================',
    '',
    `Active Animation: ${stripTitle}`,
    '',
    'Contents:',
    '1. zoetrope-drum.stl             - 12-slit rotating drum (~200mm outer diameter). Print in matte black PLA/PETG.',
    '2. zoetrope-base.stl             - Turned pedestal stand. Print in dark wood-fill PLA or walnut brown filament.',
    '3. animation-strip.png           - High-resolution 12-frame strip sized to fit inside the lower drum wall.',
    `4. animation-strip-1to1-print.svg - True 1:1 mm tiled A4/Letter SVG (${totalMm}mm × ${heightMm}mm) matched to the STL drum.`,
    '5. diy-paper-drum.svg            - Printable cardstock zoetrope drum template if you do not have a 3D printer.',
    '',
    'Assembly Tips:',
    '- For the 3D-printed drum, print animation-strip-1to1-print.svg at 100% scale (verify the 50mm bar), cut the 3 segments, and join tabs.',
    '- Alternatively print animation-strip.png scaled to match your drum inner circumference.',
    '- Curl the strip inward so frames face the center, overlap the glue tab, spin, and peer through the passing slits!',
  ].join('\n');

  return {
    drumStl,
    baseStl,
    stripPngBytes,
    stripPreviewDataUrl,
    stripTiledSvg,
    diyDrumSvg,
    readmeTxt,
  };
}

export function triggerFileDownload(
  data: Uint8Array | string,
  filename: string,
  mimeType: string
): void {
  const blob =
    typeof data === 'string'
      ? new Blob([data], { type: mimeType })
      : new Blob([data.slice().buffer], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadCompletePrintKitZip(
  artifacts: PrintKitArtifacts,
  slug: string
): void {
  const encoder = new TextEncoder();
  const zipped = zipSync({
    'zoetrope-drum.stl': artifacts.drumStl,
    'zoetrope-base.stl': artifacts.baseStl,
    'animation-strip.png': artifacts.stripPngBytes,
    'animation-strip-1to1-print.svg': encoder.encode(artifacts.stripTiledSvg),
    'diy-paper-drum.svg': encoder.encode(artifacts.diyDrumSvg),
    'README.txt': encoder.encode(artifacts.readmeTxt),
  });
  triggerFileDownload(zipped, `zoetrope-print-kit-${slug}.zip`, 'application/zip');
}

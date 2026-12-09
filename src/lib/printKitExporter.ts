import * as THREE from 'three';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import { zipSync } from 'fflate';
import {
  buildDrumAssembly,
  buildPedestalAssembly,
  createZoetropeMaterials,
} from './zoetropeGeometry';
import { ProcessedStrip } from '../types';

export interface PrintKitArtifacts {
  drumStl: Uint8Array;
  baseStl: Uint8Array;
  stripPngBytes: Uint8Array;
  stripPreviewDataUrl: string;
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
  const stlScale = 54;
  drumGroup.scale.setScalar(stlScale);
  drumGroup.updateMatrixWorld(true);
  pedestalGroup.scale.setScalar(stlScale);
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

  const diyDrumSvg = buildDiyPaperDrumSvg(stripTitle);

  const readmeTxt = [
    'DIGITAL ZOETROPE — 3D & DIY PRINT KIT',
    '=====================================',
    '',
    `Active Animation: ${stripTitle}`,
    '',
    'Contents:',
    '1. zoetrope-drum.stl     - 12-slit rotating drum (~200mm outer diameter). Print in matte black PLA/PETG.',
    '2. zoetrope-base.stl     - Turned pedestal base. Print in dark wood-fill PLA or walnut brown filament.',
    '3. animation-strip.png   - High-resolution 12-frame strip sized to fit inside the lower drum wall.',
    '4. diy-paper-drum.svg    - Printable cardstock zoetrope drum template if you do not have a 3D printer.',
    '',
    'Assembly Tips:',
    '- Print animation-strip.png at 100% scale (or scale width to match your drum inner circumference).',
    '- Cut along the solid border, curl the strip inward so frames face the center, and overlap the glue tab.',
    '- Spin clockwise or counter-clockwise and peer horizontally through the passing slits!',
  ].join('\n');

  return {
    drumStl,
    baseStl,
    stripPngBytes,
    stripPreviewDataUrl,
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
    'diy-paper-drum.svg': encoder.encode(artifacts.diyDrumSvg),
    'README.txt': encoder.encode(artifacts.readmeTxt),
  });
  triggerFileDownload(zipped, `zoetrope-print-kit-${slug}.zip`, 'application/zip');
}

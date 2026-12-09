import { useMemo } from 'react';
import { Box, Download, FileImage, FileText, Scissors, X } from 'lucide-react';
import {
  downloadCompletePrintKitZip,
  generatePrintKitArtifacts,
  triggerFileDownload,
} from '../lib/printKitExporter';
import { ProcessedStrip, ZoetropeStrip } from '../types';

interface PrintKitModalProps {
  isOpen: boolean;
  activeStrip: ZoetropeStrip | null;
  processedStrip: ProcessedStrip | null;
  onClose: () => void;
}

export function PrintKitModal({
  isOpen,
  activeStrip,
  processedStrip,
  onClose,
}: PrintKitModalProps) {
  const artifacts = useMemo(() => {
    if (!isOpen || !activeStrip || !processedStrip) return null;
    return generatePrintKitArtifacts(processedStrip, activeStrip.name);
  }, [isOpen, activeStrip, processedStrip]);

  if (!isOpen || !activeStrip || !processedStrip || !artifacts) return null;

  const slug = activeStrip.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'custom';

  const drumKb = Math.round(artifacts.drumStl.byteLength / 1024);
  const baseKb = Math.round(artifacts.baseStl.byteLength / 1024);
  const stripKb = Math.round(artifacts.stripPngBytes.byteLength / 1024);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="3D & DIY Print Kit"
        className="w-full max-w-lg rounded-2xl border border-white/[0.12] bg-[#161614]/95 text-stone-200 shadow-[0_24px_80px_rgba(0,0,0,0.75)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <div>
            <h2 className="text-sm font-semibold text-stone-100">
              3D &amp; DIY Print Kit
            </h2>
            <p className="text-[11px] text-stone-400 mt-0.5">
              3D-printable STL meshes + printable paper drum &amp; 12-frame strip
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-full hover:bg-white/[0.08] flex items-center justify-center text-stone-400 hover:text-stone-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Strip Preview */}
          <div className="rounded-xl border border-white/[0.08] bg-[#0e0e0d] p-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-stone-400">
              <span>Printable Strip Preview ({activeStrip.name})</span>
              <span>3072px × 240px + Glue Tab</span>
            </div>
            <img
              src={artifacts.stripPreviewDataUrl}
              alt="Printable animation strip preview"
              className="w-full rounded border border-white/[0.08] block"
            />
          </div>

          {/* Individual Files */}
          <div className="space-y-1.5 text-xs">
            <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.07]">
              <div className="flex items-center gap-2.5">
                <Box className="w-4 h-4 text-[#d4b46a]" />
                <div>
                  <div className="font-medium text-stone-200">zoetrope-drum.stl</div>
                  <div className="text-[11px] text-stone-500">
                    12-slit cylindrical drum (~200mm Ø · {drumKb} KB)
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  triggerFileDownload(
                    artifacts.drumStl,
                    'zoetrope-drum.stl',
                    'model/stl'
                  )
                }
                className="text-[11px] text-[#e6cfa0] hover:underline"
              >
                Download
              </button>
            </div>

            <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.07]">
              <div className="flex items-center gap-2.5">
                <Box className="w-4 h-4 text-[#d4b46a]" />
                <div>
                  <div className="font-medium text-stone-200">zoetrope-base.stl</div>
                  <div className="text-[11px] text-stone-500">
                    Turned pedestal stand ({baseKb} KB)
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  triggerFileDownload(
                    artifacts.baseStl,
                    'zoetrope-base.stl',
                    'model/stl'
                  )
                }
                className="text-[11px] text-[#e6cfa0] hover:underline"
              >
                Download
              </button>
            </div>

            <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.07]">
              <div className="flex items-center gap-2.5">
                <FileImage className="w-4 h-4 text-[#d4b46a]" />
                <div>
                  <div className="font-medium text-stone-200">animation-strip.png</div>
                  <div className="text-[11px] text-stone-500">
                    High-res 12-frame strip with cut marks ({stripKb} KB)
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  triggerFileDownload(
                    artifacts.stripPngBytes,
                    `animation-strip-${slug}.png`,
                    'image/png'
                  )
                }
                className="text-[11px] text-[#e6cfa0] hover:underline"
              >
                Download
              </button>
            </div>

            <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.07]">
              <div className="flex items-center gap-2.5">
                <Scissors className="w-4 h-4 text-[#d4b46a]" />
                <div>
                  <div className="font-medium text-stone-200">
                    animation-strip-1to1-print.svg
                  </div>
                  <div className="text-[11px] text-stone-500">
                    True 1:1 mm tiled A4/Letter strip (596.5mm × 33.5mm + 50mm bar)
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  triggerFileDownload(
                    artifacts.stripTiledSvg,
                    `animation-strip-1to1-${slug}.svg`,
                    'image/svg+xml'
                  )
                }
                className="text-[11px] text-[#e6cfa0] hover:underline"
              >
                Download
              </button>
            </div>

            <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.07]">
              <div className="flex items-center gap-2.5">
                <Scissors className="w-4 h-4 text-[#d4b46a]" />
                <div>
                  <div className="font-medium text-stone-200">diy-paper-drum.svg</div>
                  <div className="text-[11px] text-stone-500">
                    Printable cardstock slit template (no 3D printer needed)
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  triggerFileDownload(
                    artifacts.diyDrumSvg,
                    'diy-paper-drum.svg',
                    'image/svg+xml'
                  )
                }
                className="text-[11px] text-[#e6cfa0] hover:underline"
              >
                Download
              </button>
            </div>

            <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.07]">
              <div className="flex items-center gap-2.5">
                <FileText className="w-4 h-4 text-stone-400" />
                <div>
                  <div className="font-medium text-stone-300">README.txt</div>
                  <div className="text-[11px] text-stone-500">
                    Print scale &amp; assembly guide
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  triggerFileDownload(
                    artifacts.readmeTxt,
                    'README.txt',
                    'text/plain'
                  )
                }
                className="text-[11px] text-[#e6cfa0] hover:underline"
              >
                Download
              </button>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-white/[0.08] bg-black/20">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-full text-xs text-stone-300 hover:bg-white/[0.08]"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => downloadCompletePrintKitZip(artifacts, slug)}
            className="px-4 py-1.5 rounded-full text-xs font-medium bg-[#e6cfa0] hover:bg-[#edd9b1] text-[#161512] inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Complete Kit (.zip)</span>
          </button>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { Grid3X3, X } from 'lucide-react';
import { processStripImage } from '../lib/stripProcessor';
import { ProcessedStrip, StripLayout } from '../types';

export interface StripCropDraft {
  existingStripId?: string;
  name: string;
  sourceUrl: string;
  layout: StripLayout;
  cellInset: number;
}

interface StripCropModalProps {
  isOpen: boolean;
  initialDraft: StripCropDraft | null;
  onConfirm: (draft: StripCropDraft) => void;
  onClose: () => void;
}

const LAYOUT_OPTIONS: ReadonlyArray<{
  id: StripLayout;
  label: string;
  cols: number;
  rows: number;
}> = [
  { id: 'grid-4x3', label: '4×3 Grid', cols: 4, rows: 3 },
  { id: 'grid-6x2', label: '6×2 Grid', cols: 6, rows: 2 },
  { id: 'horizontal-12x1', label: '12×1 Strip', cols: 12, rows: 1 },
];

export function StripCropModal({
  isOpen,
  initialDraft,
  onConfirm,
  onClose,
}: StripCropModalProps) {
  const [name, setName] = useState(initialDraft?.name ?? 'Uploaded Strip');
  const [layout, setLayout] = useState<StripLayout>(
    initialDraft?.layout ?? 'grid-4x3'
  );
  const [cellInset, setCellInset] = useState<number>(
    initialDraft?.cellInset ?? 0.025
  );
  const [previewStrip, setPreviewStrip] = useState<ProcessedStrip | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!initialDraft) return;
    setName(initialDraft.name);
    setLayout(initialDraft.layout);
    setCellInset(initialDraft.cellInset);
  }, [initialDraft]);

  useEffect(() => {
    if (!isOpen || !initialDraft) return;
    let cancelled = false;
    processStripImage('crop-preview', initialDraft.sourceUrl, layout, cellInset)
      .then((res) => {
        if (!cancelled) setPreviewStrip(res);
      })
      .catch(() => {
        if (!cancelled) setPreviewStrip(null);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, initialDraft, layout, cellInset]);

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !previewStrip || previewStrip.frames.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let idx = 0;
    let lastTime = performance.now();

    const draw = (frameIdx: number) => {
      const f = previewStrip.frames[frameIdx];
      if (!f) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(f, 0, 0, canvas.width, canvas.height);
    };
    draw(0);

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      if (now - lastTime >= 84) {
        lastTime = now;
        idx = (idx + 1) % previewStrip.frames.length;
        draw(idx);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [previewStrip]);

  if (!isOpen || !initialDraft) return null;

  const gridMeta =
    LAYOUT_OPTIONS.find((opt) => opt.id === layout) ?? LAYOUT_OPTIONS[0];

  const handleSubmit = () => {
    onConfirm({
      ...initialDraft,
      name: name.trim() || 'Uploaded Strip',
      layout,
      cellInset,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Align Sprite Sheet Grid"
        className="w-full max-w-xl rounded-2xl border border-white/[0.12] bg-[#161614]/95 text-stone-200 shadow-[0_24px_80px_rgba(0,0,0,0.75)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-2">
            <Grid3X3 className="w-4 h-4 text-[#d4b46a]" />
            <div>
              <h2 className="text-sm font-semibold text-stone-100">
                Align 12-Frame Sprite Sheet
              </h2>
              <p className="text-[11px] text-stone-400 mt-0.5">
                Pick grid layout and trim edge seams before adding to drawer
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-full hover:bg-white/[0.08] flex items-center justify-center text-stone-400 hover:text-stone-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {/* Name + Layout row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="font-medium text-stone-300 block">
                Strip Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={48}
                className="w-full rounded-xl bg-[#0e0e0d] border border-white/[0.1] focus:border-[#d4b46a]/70 focus:outline-none px-3 py-1.5 text-stone-100"
              />
            </div>

            <div className="space-y-1.5">
              <label className="font-medium text-stone-300 block">
                Grid Layout
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {LAYOUT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setLayout(opt.id)}
                    className={`py-1.5 rounded-lg border text-[11px] font-medium transition-colors ${
                      layout === opt.id
                        ? 'border-[#d4b46a] bg-[#d4b46a]/15 text-[#e6cfa0]'
                        : 'border-white/[0.1] bg-[#0e0e0d] text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Cell Edge Trim Slider */}
          <div className="flex items-center justify-between gap-4 rounded-xl border border-white/[0.08] bg-[#0e0e0d]/70 px-3.5 py-2.5">
            <div>
              <div className="font-medium text-stone-300">
                Cell Edge Trim ({(cellInset * 100).toFixed(1)}%)
              </div>
              <div className="text-[11px] text-stone-500">
                Trims faint grid borders or padding inside each of the 12 cells
              </div>
            </div>
            <input
              type="range"
              min={0}
              max={0.12}
              step={0.005}
              value={cellInset}
              onChange={(e) => setCellInset(parseFloat(e.target.value))}
              className="w-28 accent-[#d4b46a]"
            />
          </div>

          {/* Side-by-side: Source Grid Overlay + Live 12-Frame Animated Preview */}
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_140px] gap-3 items-center">
            <div className="relative rounded-xl overflow-hidden border border-white/[0.1] bg-[#0e0e0d]">
              <img
                src={initialDraft.sourceUrl}
                alt="Sprite sheet grid overlay"
                className="w-full max-h-[210px] object-contain block"
              />
              <div
                className="pointer-events-none absolute inset-0 grid"
                style={{
                  gridTemplateColumns: `repeat(${gridMeta.cols}, minmax(0, 1fr))`,
                  gridTemplateRows: `repeat(${gridMeta.rows}, minmax(0, 1fr))`,
                }}
              >
                {Array.from({ length: 12 }, (_, idx) => (
                  <div
                    key={idx}
                    className="relative border border-[#d4b46a]/45 flex items-start justify-start p-0.5"
                  >
                    {cellInset > 0 && (
                      <div
                        className="absolute border border-dashed border-[#e6cfa0]/65 pointer-events-none"
                        style={{
                          inset: `${(cellInset * 100).toFixed(1)}%`,
                        }}
                      />
                    )}
                    <span className="rounded bg-black/65 px-1 text-[9px] font-mono text-[#e6cfa0]">
                      {idx + 1}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-col items-center gap-1.5">
              <div className="w-[128px] h-[128px] rounded-xl overflow-hidden border border-white/[0.12] bg-[#0e0e0d] shadow-inner">
                <canvas
                  ref={previewCanvasRef}
                  width={128}
                  height={128}
                  className="w-full h-full block"
                />
              </div>
              <span className="text-[10px] text-stone-400">Live loop preview</span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-white/[0.08] bg-black/20">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-full text-xs text-stone-300 hover:bg-white/[0.08]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            className="px-4 py-1.5 rounded-full text-xs font-medium bg-[#e6cfa0] hover:bg-[#edd9b1] text-[#161512]"
          >
            {initialDraft.existingStripId ? 'Save Changes' : 'Add Strip'}
          </button>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { ProcessedStrip } from '../types';
import { exportStripGif } from '../lib/mediaExporter';

interface MotionPreview2DProps {
  processedStrip: ProcessedStrip | null;
  speed: number;
  isPlaying: boolean;
  isReversed: boolean;
  manualFrameIndex: number;
  stripName: string;
}

export function MotionPreview2D({
  processedStrip,
  speed,
  isPlaying,
  isReversed,
  manualFrameIndex,
  stripName,
}: MotionPreview2DProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const speedRef = useRef(speed);
  const isPlayingRef = useRef(isPlaying);
  const isReversedRef = useRef(isReversed);
  const frameFloatRef = useRef(manualFrameIndex);

  speedRef.current = speed;
  isPlayingRef.current = isPlaying;
  isReversedRef.current = isReversed;

  const [exportingGif, setExportingGif] = useState(false);

  // Keep canvas in sync when stepping frames manually via keyboard
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !processedStrip || processedStrip.frames.length === 0) return;
    const len = processedStrip.frames.length;
    const normalized = ((manualFrameIndex % len) + len) % len;
    if (!isPlaying || speed <= 0.001) {
      frameFloatRef.current = normalized;
      const ctx = canvas.getContext('2d');
      const frame = processedStrip.frames[normalized];
      if (ctx && frame) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(frame, 0, 0, canvas.width, canvas.height);
      }
    }
  }, [manualFrameIndex, isPlaying, speed, processedStrip]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !processedStrip || processedStrip.frames.length === 0) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const frameCount = processedStrip.frames.length;
    let rafId = 0;
    let lastTime = performance.now();
    let lastRenderedIdx = -1;

    const renderFrame = (idx: number) => {
      const frame = processedStrip.frames[idx];
      if (!frame) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(frame, 0, 0, canvas.width, canvas.height);
    };

    const initialIdx =
      ((Math.floor(frameFloatRef.current) % frameCount) + frameCount) %
      frameCount;
    renderFrame(initialIdx);
    lastRenderedIdx = initialIdx;

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const s = speedRef.current;
      const playing = isPlayingRef.current && s > 0.001;
      if (!playing) return;

      const fps = 2 + s * 22;
      const dir = isReversedRef.current ? -1 : 1;
      frameFloatRef.current =
        (((frameFloatRef.current + dir * fps * dt) % frameCount) + frameCount) %
        frameCount;
      const idx = Math.floor(frameFloatRef.current) % frameCount;

      if (idx !== lastRenderedIdx) {
        lastRenderedIdx = idx;
        renderFrame(idx);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [processedStrip]);

  const effectiveFps = speed <= 0.001 ? 12 : 2 + speed * 22;
  const slug =
    stripName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'strip';

  const handleDownloadGif = async () => {
    if (!processedStrip || exportingGif) return;
    setExportingGif(true);
    try {
      await exportStripGif(processedStrip, effectiveFps, isReversed, slug);
    } catch (err) {
      console.error('Failed to export GIF:', err);
    } finally {
      setExportingGif(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-10 w-full h-full flex flex-col items-center justify-center pb-8 select-none"
      style={{
        background:
          'radial-gradient(circle at 50% 48%, #181715 0%, #0d0d0c 60%, #070707 100%)',
      }}
      aria-label="2D Looping Motion Preview"
    >
      <div className="relative w-[min(60vmin,440px)] h-[min(60vmin,440px)] rounded-xl overflow-hidden shadow-[0_24px_80px_rgba(0,0,0,0.85)] ring-1 ring-white/[0.06]">
        {processedStrip ? (
          <canvas
            ref={canvasRef}
            width={512}
            height={512}
            className="w-full h-full block"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-xs text-stone-400">
            Loading sequence...
          </div>
        )}
        {/* Soft edge vignette */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            boxShadow: 'inset 0 0 38px 10px rgba(8, 8, 8, 0.55)',
          }}
        />
      </div>

      {/* Compact Download GIF Button */}
      {processedStrip && (
        <button
          type="button"
          disabled={exportingGif}
          onClick={handleDownloadGif}
          title="Download looping GIF"
          className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-white/[0.1] bg-white/[0.06] hover:bg-white/[0.12] backdrop-blur-md text-[11px] font-medium text-stone-200 transition-colors disabled:opacity-50"
        >
          <Download className="w-3.5 h-3.5 text-[#d4b46a]" />
          <span>{exportingGif ? 'Exporting GIF...' : 'Download GIF'}</span>
        </button>
      )}
    </div>
  );
}

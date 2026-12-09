import { useEffect, useRef } from 'react';
import { ProcessedStrip } from '../types';

interface MotionPreview2DProps {
  processedStrip: ProcessedStrip | null;
  speed: number;
}

export function MotionPreview2D({ processedStrip, speed }: MotionPreview2DProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const speedRef = useRef(speed);
  speedRef.current = speed;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !processedStrip || processedStrip.frames.length === 0) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTime = performance.now();
    let frameFloat = 0;
    let lastRenderedIdx = -1;

    const renderFrame = (idx: number) => {
      const frame = processedStrip.frames[idx];
      if (!frame) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(frame, 0, 0, canvas.width, canvas.height);
    };

    renderFrame(0);

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const s = speedRef.current;
      const fps = s <= 0.001 ? 0 : 2 + s * 22;
      frameFloat = (frameFloat + fps * dt) % processedStrip.frames.length;
      const idx = Math.floor(frameFloat) % processedStrip.frames.length;

      if (idx !== lastRenderedIdx) {
        lastRenderedIdx = idx;
        renderFrame(idx);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [processedStrip]);

  return (
    <div
      className="fixed inset-0 w-full h-full flex items-center justify-center select-none"
      style={{
        background:
          'radial-gradient(circle at 50% 48%, #181715 0%, #0d0d0c 60%, #070707 100%)',
      }}
      aria-label="2D Looping Motion Preview"
    >
      <div className="relative w-[min(62vmin,440px)] h-[min(62vmin,440px)] rounded-xl overflow-hidden shadow-[0_24px_80px_rgba(0,0,0,0.85)] ring-1 ring-white/[0.06]">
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
    </div>
  );
}

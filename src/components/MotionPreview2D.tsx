import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import { ProcessedStrip } from '../types';
import {
  exportStripGif,
  exportStripWebM,
  isWebMExportSupported,
} from '../lib/mediaExporter';

interface MotionPreview2DProps {
  processedStrip: ProcessedStrip | null;
  speed: number;
  isPlaying: boolean;
  isReversed: boolean;
  manualFrameIndex: number;
  stripName: string;
  onTogglePlay: () => void;
  onToggleReverse: () => void;
  onScrubFrame: (index: number) => void;
  onStepFrame: (delta: number) => void;
}

export function MotionPreview2D({
  processedStrip,
  speed,
  isPlaying,
  isReversed,
  manualFrameIndex,
  stripName,
  onTogglePlay,
  onToggleReverse,
  onScrubFrame,
  onStepFrame,
}: MotionPreview2DProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const speedRef = useRef(speed);
  const isPlayingRef = useRef(isPlaying);
  const isReversedRef = useRef(isReversed);
  const frameFloatRef = useRef(manualFrameIndex);

  speedRef.current = speed;
  isPlayingRef.current = isPlaying;
  isReversedRef.current = isReversed;

  const [displayFrameIdx, setDisplayFrameIdx] = useState(manualFrameIndex);
  const [exportingType, setExportingType] = useState<'gif' | 'webm' | null>(
    null
  );
  const webmSupported = isWebMExportSupported();

  // Keep canvas in sync when scrubbing or stepping manually
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !processedStrip || processedStrip.frames.length === 0) return;
    const len = processedStrip.frames.length;
    const normalized = ((manualFrameIndex % len) + len) % len;
    if (!isPlaying || speed <= 0.001) {
      frameFloatRef.current = normalized;
      setDisplayFrameIdx(normalized);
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
    setDisplayFrameIdx(initialIdx);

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
        setDisplayFrameIdx(idx);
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

  const handleExport = async (type: 'gif' | 'webm') => {
    if (!processedStrip || exportingType) return;
    setExportingType(type);
    try {
      if (type === 'gif') {
        await exportStripGif(processedStrip, effectiveFps, isReversed, slug);
      } else {
        await exportStripWebM(processedStrip, effectiveFps, isReversed, slug);
      }
    } catch (err) {
      console.error(`Failed to export ${type}:`, err);
    } finally {
      setExportingType(null);
    }
  };

  const frameCount = processedStrip?.frames.length ?? 12;

  return (
    <div
      className="fixed inset-0 w-full h-full flex flex-col items-center justify-center pb-10 select-none"
      style={{
        background:
          'radial-gradient(circle at 50% 48%, #181715 0%, #0d0d0c 60%, #070707 100%)',
      }}
      aria-label="2D Looping Motion Preview"
    >
      <div className="relative w-[min(56vmin,420px)] h-[min(56vmin,420px)] rounded-xl overflow-hidden shadow-[0_24px_80px_rgba(0,0,0,0.85)] ring-1 ring-white/[0.06]">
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

      {/* Sleek Playback Scrubber & Share Pill */}
      {processedStrip && (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2 px-3 py-1.5 rounded-full border border-white/[0.09] bg-[#161614]/85 backdrop-blur-md shadow-[0_10px_30px_rgba(0,0,0,0.45)] text-stone-300">
          <button
            type="button"
            onClick={onTogglePlay}
            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            aria-label={isPlaying ? 'Pause animation' : 'Play animation'}
            className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-white/[0.1] text-stone-200 transition-colors"
          >
            {isPlaying && speed > 0.001 ? (
              <Pause className="w-3.5 h-3.5" />
            ) : (
              <Play className="w-3.5 h-3.5 translate-x-[0.5px]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onStepFrame(-1)}
            title="Previous frame (←)"
            aria-label="Previous frame"
            className="w-5 h-5 rounded-full flex items-center justify-center hover:bg-white/[0.1] text-stone-400 hover:text-stone-100 transition-colors"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>

          {/* 12 interactive frame dots */}
          <div
            className="flex items-center gap-1 px-0.5"
            role="group"
            aria-label="Frame scrubber"
          >
            {Array.from({ length: frameCount }, (_, i) => {
              const active = i === displayFrameIdx;
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => onScrubFrame(i)}
                  title={`Jump to frame ${i + 1}`}
                  aria-label={`Frame ${i + 1}`}
                  className={`rounded-full transition-all ${
                    active
                      ? 'w-2 h-2 bg-[#d4b46a] shadow-[0_0_8px_rgba(212,180,106,0.6)]'
                      : 'w-1.5 h-1.5 bg-white/20 hover:bg-white/45'
                  }`}
                />
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => onStepFrame(1)}
            title="Next frame (→)"
            aria-label="Next frame"
            className="w-5 h-5 rounded-full flex items-center justify-center hover:bg-white/[0.1] text-stone-400 hover:text-stone-100 transition-colors"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>

          <span className="text-[10px] font-mono tabular-nums text-stone-400 w-9 text-center">
            {String(displayFrameIdx + 1).padStart(2, '0')}/{frameCount}
          </span>

          <div className="w-px h-3.5 bg-white/[0.1]" />

          <button
            type="button"
            onClick={onToggleReverse}
            title={isReversed ? 'Direction: Reverse (R)' : 'Direction: Forward (R)'}
            aria-label="Reverse playback direction"
            className={`w-6 h-6 rounded-full flex items-center justify-center transition-colors ${
              isReversed
                ? 'bg-[#d4b46a]/20 text-[#e6cfa0]'
                : 'hover:bg-white/[0.1] text-stone-400 hover:text-stone-100'
            }`}
          >
            <RotateCcw className="w-3 h-3" />
          </button>

          <div className="w-px h-3.5 bg-white/[0.1]" />

          <button
            type="button"
            disabled={Boolean(exportingType)}
            onClick={() => handleExport('gif')}
            title="Export looping GIF"
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-white/[0.07] hover:bg-white/[0.14] text-stone-200 transition-colors disabled:opacity-50"
          >
            <Download className="w-2.5 h-2.5 text-[#d4b46a]" />
            <span>{exportingType === 'gif' ? 'GIF...' : 'GIF'}</span>
          </button>

          {webmSupported && (
            <button
              type="button"
              disabled={Boolean(exportingType)}
              onClick={() => handleExport('webm')}
              title="Export looping WebM video"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-white/[0.07] hover:bg-white/[0.14] text-stone-200 transition-colors disabled:opacity-50"
            >
              <span>{exportingType === 'webm' ? 'WebM...' : 'WebM'}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

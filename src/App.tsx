import { DragEvent, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eye, Film, Lightbulb, Upload } from 'lucide-react';
import { CameraPreset, ZoetropeCanvas3D } from './components/ZoetropeCanvas3D';
import { MotionPreview2D } from './components/MotionPreview2D';
import { DrawerPanel } from './components/DrawerPanel';
import { SettingsModal } from './components/SettingsModal';
import { StripCropDraft, StripCropModal } from './components/StripCropModal';
import { generateZoetropeStrip } from './lib/geminiApi';
import {
  detectLayout,
  fileToDataUrl,
  loadImageElement,
  packProcessedToGridDataUrl,
  processStripImage,
} from './lib/stripProcessor';
import {
  deleteCustomStrip,
  loadCustomStrips,
  loadSettings,
  saveCustomStrip,
  saveSettings,
} from './lib/storage';
import {
  AppSettings,
  GenerationState,
  LightingTheme,
  ProcessedStrip,
  ReferenceImageData,
  StylePreset,
  ViewMode,
  ZoetropeStrip,
} from './types';

const PrintKitModal = lazy(() =>
  import('./components/PrintKitModal').then((m) => ({
    default: m.PrintKitModal,
  }))
);

const PRESET_STRIPS: ZoetropeStrip[] = [
  {
    id: 'preset-huss',
    name: 'Huss Huss Huss',
    sourceUrl: '/strips/huss.jpg',
    layout: 'grid-4x3',
    isPreset: true,
    createdAt: 0,
  },
  {
    id: 'preset-trex',
    name: 'Striding T-Rex',
    sourceUrl: '/strips/trex.jpg',
    layout: 'grid-4x3',
    isPreset: true,
    createdAt: 1,
  },
  {
    id: 'preset-horse',
    name: 'Galloping Horse',
    sourceUrl: '/strips/horse.jpg',
    layout: 'grid-4x3',
    isPreset: true,
    createdAt: 2,
  },
  {
    id: 'preset-waves',
    name: 'Cresting Waves',
    sourceUrl: '/strips/waves.jpg',
    layout: 'grid-4x3',
    isPreset: true,
    createdAt: 3,
  },
  {
    id: 'preset-fox',
    name: 'Running Fox',
    sourceUrl: '/strips/fox.svg',
    layout: 'grid-4x3',
    isPreset: true,
    cellInset: 0,
    createdAt: 4,
  },
  {
    id: 'preset-owl',
    name: 'Hovering Owl',
    sourceUrl: '/strips/owl.svg',
    layout: 'grid-4x3',
    isPreset: true,
    cellInset: 0,
    createdAt: 5,
  },
  {
    id: 'preset-dancer',
    name: 'Leaping Silhouette',
    sourceUrl: '/strips/dancer.svg',
    layout: 'grid-4x3',
    isPreset: true,
    cellInset: 0,
    createdAt: 6,
  },
];

export default function App() {
  const [viewMode, setViewMode] = useState<ViewMode>('3d');
  const [lightingTheme, setLightingTheme] = useState<LightingTheme>('light');
  const [speed, setSpeed] = useState<number>(0.42);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [isReversed, setIsReversed] = useState<boolean>(false);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('overview');
  const [manualFrameIndex, setManualFrameIndex] = useState<number>(0);
  const [stepTrigger, setStepTrigger] = useState<{ seq: number; delta: number }>({
    seq: 0,
    delta: 0,
  });
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [printKitOpen, setPrintKitOpen] = useState<boolean>(false);
  const [cropDraft, setCropDraft] = useState<StripCropDraft | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);
  const dragDepthRef = useRef<number>(0);

  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [customStrips, setCustomStrips] = useState<ZoetropeStrip[]>([]);
  const [activeStripId, setActiveStripId] = useState<string>('preset-huss');
  const [processedMap, setProcessedMap] = useState<
    Record<string, ProcessedStrip>
  >({});
  const [generationState, setGenerationState] = useState<GenerationState>({
    status: 'idle',
  });

  const abortControllerRef = useRef<AbortController | null>(null);
  const processedCacheRef = useRef<
    Map<string, { key: string; value: ProcessedStrip }>
  >(new Map());

  const allStrips = useMemo(
    () => [...PRESET_STRIPS, ...customStrips],
    [customStrips]
  );

  // Load persisted custom strips from IndexedDB on mount
  useEffect(() => {
    let mounted = true;
    loadCustomStrips().then((loaded) => {
      if (mounted && loaded.length > 0) {
        setCustomStrips(loaded);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Process strips incrementally with per-strip caching so adding/deleting never flickers existing strips
  useEffect(() => {
    let cancelled = false;

    const processAll = async () => {
      const cache = processedCacheRef.current;
      const activeIds = new Set(allStrips.map((s) => s.id));
      for (const cachedId of cache.keys()) {
        if (!activeIds.has(cachedId)) {
          cache.delete(cachedId);
        }
      }

      const nextEntries = await Promise.all(
        allStrips.map(async (strip) => {
          const inset =
            typeof strip.cellInset === 'number'
              ? strip.cellInset
              : settings.cellInset;
          const cacheKey = `${strip.id}|${strip.sourceUrl.length}:${strip.sourceUrl.slice(
            0,
            64
          )}|${strip.layout ?? 'auto'}|${inset}`;
          const cached = cache.get(strip.id);
          if (cached && cached.key === cacheKey) {
            return [strip.id, cached.value] as const;
          }

          try {
            const processed = await processStripImage(
              strip.id,
              strip.sourceUrl,
              strip.layout,
              inset
            );
            cache.set(strip.id, { key: cacheKey, value: processed });
            return [strip.id, processed] as const;
          } catch (err) {
            console.error(`Failed to process strip ${strip.id}:`, err);
            return null;
          }
        })
      );

      if (cancelled) return;
      const map: Record<string, ProcessedStrip> = {};
      for (const entry of nextEntries) {
        if (entry) {
          map[entry[0]] = entry[1];
        }
      }
      setProcessedMap(map);
    };

    processAll();
    return () => {
      cancelled = true;
    };
  }, [allStrips, settings.cellInset]);

  const activeStrip = useMemo(
    () => allStrips.find((s) => s.id === activeStripId) ?? allStrips[0] ?? null,
    [allStrips, activeStripId]
  );

  const activeProcessedStrip = activeStrip
    ? processedMap[activeStrip.id] ?? null
    : null;

  const handleSaveSettings = useCallback((next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
  }, []);

  const handleQuickSetStylePreset = useCallback((preset: StylePreset) => {
    setSettings((prev) => {
      const next = { ...prev, stylePreset: preset };
      saveSettings(next);
      return next;
    });
  }, []);

  const handleCancelGeneration = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setGenerationState({ status: 'idle' });
  }, []);

  const handleGenerateStrip = useCallback(
    async (
      prompt: string,
      referenceImage: ReferenceImageData | null,
      remixStrip?: ZoetropeStrip | null
    ) => {
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setGenerationState({ status: 'generating' });

      try {
        let remixSource:
          | { mimeType: string; base64: string; originalPrompt?: string }
          | undefined;
        if (remixStrip) {
          const processed = processedMap[remixStrip.id];
          if (!processed) {
            throw new Error('Selected strip is still processing.');
          }
          const packed = packProcessedToGridDataUrl(processed);
          remixSource = {
            mimeType: packed.mimeType,
            base64: packed.base64,
            originalPrompt: remixStrip.prompt || remixStrip.name,
          };
        }

        const result = await generateZoetropeStrip({
          prompt,
          referenceImage,
          remixSource,
          settings,
          signal: controller.signal,
        });

        const baseName = remixStrip
          ? `${remixStrip.name} Remix`
          : prompt;
        const newStrip: ZoetropeStrip = {
          id: `custom-${Date.now()}`,
          name: baseName.slice(0, 42),
          sourceUrl: result.dataUrl,
          layout: 'grid-4x3',
          isPreset: false,
          prompt: remixStrip
            ? `${remixStrip.prompt || remixStrip.name} (${prompt})`
            : prompt,
          modelVersion: result.modelVersion,
          createdAt: Date.now(),
        };

        await saveCustomStrip(newStrip);
        setCustomStrips((prev) => [newStrip, ...prev]);
        setActiveStripId(newStrip.id);
        setViewMode('2d');
        setGenerationState({ status: 'idle' });
      } catch (err) {
        if (controller.signal.aborted) {
          setGenerationState({ status: 'idle' });
          return;
        }
        const message =
          err instanceof Error
            ? err.message
            : 'Failed to generate 12-frame loop.';
        setGenerationState({ status: 'error', message });
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
      }
    },
    [processedMap, settings]
  );

  const handleUploadStripFile = useCallback(
    async (file: File) => {
      try {
        const { dataUrl } = await fileToDataUrl(file);
        const img = await loadImageElement(dataUrl);
        const detected = detectLayout(
          img.naturalWidth || img.width,
          img.naturalHeight || img.height
        );
        setCropDraft({
          name: file.name.replace(/\.[^.]+$/, '') || 'Uploaded Strip',
          sourceUrl: dataUrl,
          layout: detected,
          cellInset: settings.cellInset,
        });
        setGenerationState({ status: 'idle' });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Could not load uploaded strip.';
        setGenerationState({ status: 'error', message });
      }
    },
    [settings.cellInset]
  );

  const handleEditStripCrop = useCallback(
    (strip: ZoetropeStrip) => {
      setCropDraft({
        existingStripId: strip.id,
        name: strip.name,
        sourceUrl: strip.sourceUrl,
        layout: strip.layout ?? 'grid-4x3',
        cellInset:
          typeof strip.cellInset === 'number'
            ? strip.cellInset
            : settings.cellInset,
      });
    },
    [settings.cellInset]
  );

  const handleConfirmStripCrop = useCallback(async (draft: StripCropDraft) => {
    if (draft.existingStripId) {
      let updatedStrip: ZoetropeStrip | null = null;
      setCustomStrips((prev) =>
        prev.map((s) => {
          if (s.id !== draft.existingStripId) return s;
          updatedStrip = {
            ...s,
            name: draft.name,
            layout: draft.layout,
            cellInset: draft.cellInset,
          };
          return updatedStrip;
        })
      );
      if (updatedStrip) {
        await saveCustomStrip(updatedStrip);
      }
      setCropDraft(null);
      return;
    }

    const newStrip: ZoetropeStrip = {
      id: `upload-${Date.now()}`,
      name: draft.name,
      sourceUrl: draft.sourceUrl,
      layout: draft.layout,
      cellInset: draft.cellInset,
      isPreset: false,
      createdAt: Date.now(),
    };
    await saveCustomStrip(newStrip);
    setCustomStrips((prev) => [newStrip, ...prev]);
    setActiveStripId(newStrip.id);
    setCropDraft(null);
  }, []);

  const handleDragEnter = useCallback((e: DragEvent<HTMLElement>) => {
    if (!Array.from(e.dataTransfer.types).includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDraggingFile(true);
  }, []);

  const handleDragOver = useCallback((e: DragEvent<HTMLElement>) => {
    if (!Array.from(e.dataTransfer.types).includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  }, []);

  const handleDragLeave = useCallback((e: DragEvent<HTMLElement>) => {
    if (!Array.from(e.dataTransfer.types).includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDraggingFile(false);
    }
  }, []);

  const handleDrop = useCallback(
    (e: DragEvent<HTMLElement>) => {
      e.preventDefault();
      dragDepthRef.current = 0;
      setIsDraggingFile(false);
      const file = Array.from(e.dataTransfer.files).find((f) =>
        f.type.startsWith('image/')
      );
      if (file) {
        handleUploadStripFile(file);
      }
    },
    [handleUploadStripFile]
  );

  const handleDeleteCustomStrip = useCallback(
    async (id: string) => {
      await deleteCustomStrip(id);
      setCustomStrips((prev) => prev.filter((s) => s.id !== id));
      if (activeStripId === id) {
        setActiveStripId('preset-huss');
      }
    },
    [activeStripId]
  );

  const handleTogglePlay = useCallback(() => {
    setIsPlaying((p) => {
      if (!p && speed <= 0.001) {
        setSpeed(0.42);
      }
      return !p;
    });
  }, [speed]);

  const handleToggleReverse = useCallback(() => {
    setIsReversed((r) => !r);
  }, []);

  const handleScrubFrame = useCallback((index: number) => {
    setIsPlaying(false);
    setManualFrameIndex(((index % 12) + 12) % 12);
  }, []);

  const handleStepFrame = useCallback((delta: number) => {
    setIsPlaying(false);
    setManualFrameIndex((prev) => (((prev + delta) % 12) + 12) % 12);
    setStepTrigger((prev) => ({ seq: prev.seq + 1, delta }));
  }, []);

  const handleSwitchViewMode = useCallback((next: ViewMode) => {
    setViewMode(next);
    if (next === '2d' && typeof window !== 'undefined' && window.innerWidth < 1024) {
      setDrawerOpen(false);
    }
  }, []);

  // Global keyboard shortcuts (Space, Left/Right, R, 2/3, Esc)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (settingsOpen || printKitOpen || cropDraft) {
        if (e.key === 'Escape') {
          setSettingsOpen(false);
          setPrintKitOpen(false);
          setCropDraft(null);
        }
        return;
      }

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleStepFrame(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleStepFrame(1);
      } else if (e.key === 'r' || e.key === 'R') {
        handleToggleReverse();
      } else if (e.key === '2') {
        handleSwitchViewMode('2d');
      } else if (e.key === '3') {
        handleSwitchViewMode('3d');
      } else if (e.key === 'Escape' && drawerOpen) {
        setDrawerOpen(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    cropDraft,
    drawerOpen,
    handleStepFrame,
    handleSwitchViewMode,
    handleTogglePlay,
    handleToggleReverse,
    printKitOpen,
    settingsOpen,
  ]);

  const isLight3D = viewMode === '3d' && lightingTheme === 'light';
  const sliderPct = Math.round(speed * 100);

  return (
    <main
      className="relative w-screen h-screen overflow-hidden select-none"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Main Viewport: 3D Zoetrope or 2D Looping Motion Preview */}
      {viewMode === '3d' ? (
        <ZoetropeCanvas3D
          processedStrip={activeProcessedStrip}
          speed={speed}
          lightingTheme={lightingTheme}
          strobeSync={settings.strobeSync}
          isPlaying={isPlaying}
          isReversed={isReversed}
          cameraPreset={cameraPreset}
          stepTrigger={stepTrigger}
        />
      ) : (
        <MotionPreview2D
          processedStrip={activeProcessedStrip}
          speed={speed}
          isPlaying={isPlaying}
          isReversed={isReversed}
          manualFrameIndex={manualFrameIndex}
          stripName={activeStrip?.name ?? 'strip'}
          onTogglePlay={handleTogglePlay}
          onToggleReverse={handleToggleReverse}
          onScrubFrame={handleScrubFrame}
          onStepFrame={handleStepFrame}
        />
      )}

      {/* Top-Left: Lightbulb & Peephole Camera Toggle (hidden in 2D preview) */}
      {viewMode === '3d' && (
        <div className="fixed top-5 left-5 z-30 flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              setLightingTheme((t) => (t === 'light' ? 'dark' : 'light'))
            }
            title={
              lightingTheme === 'light'
                ? 'Switch to Theater Dark mode'
                : 'Switch to Studio Light mode'
            }
            aria-label="Toggle studio lighting"
            className={`w-[34px] h-[34px] rounded-full flex items-center justify-center backdrop-blur-md transition-all border ${
              isLight3D
                ? 'bg-black/[0.05] hover:bg-black/[0.1] border-black/[0.12] text-stone-700'
                : 'bg-white/[0.08] hover:bg-white/[0.15] border-white/[0.14] text-stone-200'
            }`}
          >
            <Lightbulb className="w-4 h-4 stroke-[1.7]" />
          </button>

          <button
            type="button"
            onClick={() =>
              setCameraPreset((c) => (c === 'overview' ? 'peephole' : 'overview'))
            }
            title={
              cameraPreset === 'overview'
                ? 'Peephole view (look through viewing slits)'
                : 'Return to Overview camera'
            }
            aria-label="Toggle peephole camera view"
            className={`w-[34px] h-[34px] rounded-full flex items-center justify-center backdrop-blur-md transition-all border ${
              cameraPreset === 'peephole'
                ? 'bg-[#d4b46a] border-[#d4b46a] text-[#161512]'
                : isLight3D
                ? 'bg-black/[0.05] hover:bg-black/[0.1] border-black/[0.12] text-stone-700'
                : 'bg-white/[0.08] hover:bg-white/[0.15] border-white/[0.14] text-stone-200'
            }`}
          >
            <Eye className="w-4 h-4 stroke-[1.7]" />
          </button>
        </div>
      )}

      {/* Top-Center: Minimal Playback Speed Slider (no numbers or +/- labels) */}
      <div className="fixed top-5 left-1/2 -translate-x-1/2 z-30 flex items-center h-[34px]">
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={speed}
          onChange={(e) => setSpeed(parseFloat(e.target.value))}
          aria-label="Playback speed"
          className="zoetrope-speed-slider w-[124px]"
          style={{
            background: isLight3D
              ? `linear-gradient(to right, #c8a862 0%, #c8a862 ${sliderPct}%, rgba(28, 25, 22, 0.2) ${sliderPct}%, rgba(28, 25, 22, 0.2) 100%)`
              : `linear-gradient(to right, #d4b46a 0%, #d4b46a ${sliderPct}%, rgba(255, 255, 255, 0.22) ${sliderPct}%, rgba(255, 255, 255, 0.22) 100%)`,
          }}
        />
      </div>

      {/* Top-Right: Strip Drawer Toggle */}
      <button
        type="button"
        onClick={() => setDrawerOpen((o) => !o)}
        title={drawerOpen ? 'Close animation strips' : 'Open animation strips'}
        aria-label="Toggle strips drawer"
        className={`fixed top-5 right-5 z-30 w-[34px] h-[34px] rounded-full flex items-center justify-center backdrop-blur-md transition-all border ${
          drawerOpen
            ? 'bg-[#d4b46a] border-[#d4b46a] text-[#161512]'
            : isLight3D
            ? 'bg-black/[0.05] hover:bg-black/[0.1] border-black/[0.12] text-stone-700'
            : 'bg-white/[0.08] hover:bg-white/[0.15] border-white/[0.14] text-stone-200'
        }`}
      >
        <Film className="w-4 h-4 stroke-[1.7]" />
      </button>

      {/* Right-Side Drawer Panel */}
      <DrawerPanel
        isOpen={drawerOpen}
        strips={allStrips}
        processedMap={processedMap}
        activeStripId={activeStrip?.id ?? ''}
        onSelectStrip={(id) => {
          setActiveStripId(id);
          if (typeof window !== 'undefined' && window.innerWidth < 768) {
            setDrawerOpen(false);
          }
        }}
        onDeleteCustomStrip={handleDeleteCustomStrip}
        onGenerateStrip={handleGenerateStrip}
        onCancelGeneration={handleCancelGeneration}
        onUploadStripFile={handleUploadStripFile}
        onEditStripCrop={handleEditStripCrop}
        onQuickSetStylePreset={handleQuickSetStylePreset}
        generationState={generationState}
        settings={settings}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenPrintKit={() => setPrintKitOpen(true)}
      />

      {/* Bottom-Center: Dual-Peephole View Mode Toggle + Micro-Caption */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-1.5">
        <button
          type="button"
          onClick={() => handleSwitchViewMode(viewMode === '3d' ? '2d' : '3d')}
          title={
            viewMode === '3d'
              ? 'Switch to 2D looping motion preview'
              : 'Return to 3D zoetrope drum'
          }
          aria-label="Toggle 2D motion preview"
          className={`w-[38px] h-[30px] rounded-[10px] flex items-center justify-center backdrop-blur-md transition-all border ${
            viewMode === '2d'
              ? 'bg-[#d4b46a] border-[#d4b46a] text-[#161512] shadow-[0_0_20px_rgba(212,180,106,0.3)]'
              : isLight3D
              ? 'bg-black/[0.05] hover:bg-black/[0.1] border-black/[0.12] text-stone-700'
              : 'bg-white/[0.08] hover:bg-white/[0.15] border-white/[0.14] text-stone-200'
          }`}
        >
          {/* Dual-peephole / infinity-eyes zoetrope viewer icon */}
          <svg
            width="18"
            height="10"
            viewBox="0 0 22 12"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <circle
              cx="6.5"
              cy="6"
              r="3.8"
              stroke="currentColor"
              strokeWidth="1.6"
            />
            <circle
              cx="15.5"
              cy="6"
              r="3.8"
              stroke="currentColor"
              strokeWidth="1.6"
            />
            <path
              d="M10.3 6H11.7"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </svg>
        </button>

        <p
          className={`text-[10px] tracking-wide whitespace-nowrap ${
            isLight3D ? 'text-stone-500/80' : 'text-stone-500/85'
          }`}
        >
          Built in Antigravity · Powered by Nano Banana 3
        </p>
      </div>

      {/* Modals (conditionally mounted so local draft state resets on open) */}
      {settingsOpen && (
        <SettingsModal
          isOpen={settingsOpen}
          settings={settings}
          onSave={handleSaveSettings}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {printKitOpen && (
        <Suspense fallback={null}>
          <PrintKitModal
            isOpen={printKitOpen}
            activeStrip={activeStrip}
            processedStrip={activeProcessedStrip}
            onClose={() => setPrintKitOpen(false)}
          />
        </Suspense>
      )}

      {cropDraft && (
        <StripCropModal
          isOpen={Boolean(cropDraft)}
          initialDraft={cropDraft}
          onConfirm={handleConfirmStripCrop}
          onClose={() => setCropDraft(null)}
        />
      )}

      {isDraggingFile && (
        <div className="fixed inset-0 z-50 pointer-events-none flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="rounded-2xl border-2 border-dashed border-[#d4b46a]/80 bg-[#161614]/90 px-8 py-6 text-center shadow-[0_24px_80px_rgba(0,0,0,0.7)]">
            <Upload className="w-7 h-7 text-[#d4b46a] mx-auto mb-2" />
            <p className="text-sm font-medium text-stone-100">
              Drop 12-frame sprite sheet to import
            </p>
            <p className="text-[11px] text-stone-400 mt-1">
              Supports 4×3, 6×2, or 12×1 images with live grid alignment
            </p>
          </div>
        </div>
      )}
    </main>
  );
}

import { ChangeEvent, useRef, useState } from 'react';
import {
  Download,
  ImagePlus,
  KeyRound,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  AppSettings,
  GenerationState,
  ProcessedStrip,
  ReferenceImageData,
  StylePreset,
  ZoetropeStrip,
} from '../types';
import { fileToDataUrl } from '../lib/stripProcessor';

interface DrawerPanelProps {
  isOpen: boolean;
  strips: ZoetropeStrip[];
  processedMap: Record<string, ProcessedStrip>;
  activeStripId: string;
  onSelectStrip: (id: string) => void;
  onDeleteCustomStrip: (id: string) => void;
  onGenerateStrip: (
    prompt: string,
    referenceImage: ReferenceImageData | null,
    remixStrip?: ZoetropeStrip | null
  ) => void;
  onCancelGeneration: () => void;
  onUploadStripFile: (file: File) => void;
  onEditStripCrop: (strip: ZoetropeStrip) => void;
  onQuickSetStylePreset: (preset: StylePreset) => void;
  generationState: GenerationState;
  settings: AppSettings;
  onOpenSettings: () => void;
  onOpenPrintKit: () => void;
}

export function DrawerPanel({
  isOpen,
  strips,
  processedMap,
  activeStripId,
  onSelectStrip,
  onDeleteCustomStrip,
  onGenerateStrip,
  onCancelGeneration,
  onUploadStripFile,
  onEditStripCrop,
  onQuickSetStylePreset,
  generationState,
  settings,
  onOpenSettings,
  onOpenPrintKit,
}: DrawerPanelProps) {
  const [generatorExpanded, setGeneratorExpanded] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [referenceImage, setReferenceImage] =
    useState<ReferenceImageData | null>(null);
  const [remixTarget, setRemixTarget] = useState<ZoetropeStrip | null>(null);

  const refInputRef = useRef<HTMLInputElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const isGenerating = generationState.status === 'generating';

  const handleRefFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = await fileToDataUrl(file);
      setReferenceImage({
        name: file.name,
        ...parsed,
      });
    } catch {
      // Ignore unreadable image
    }
  };

  const handleStripFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    onUploadStripFile(file);
  };

  const handleGenerateClick = () => {
    if (!prompt.trim() || isGenerating) return;
    onGenerateStrip(prompt.trim(), referenceImage, remixTarget);
  };

  const handleStartRemix = (strip: ZoetropeStrip) => {
    setRemixTarget(strip);
    setGeneratorExpanded(true);
    setPrompt('');
  };

  return (
    <aside
      className="fixed top-[62px] right-5 z-30 w-[348px] max-w-[calc(100vw-40px)] max-h-[calc(100vh-110px)] flex flex-col rounded-2xl border border-white/[0.1] bg-[#161614]/90 backdrop-blur-xl shadow-[0_20px_60px_rgba(0,0,0,0.55)] text-stone-200 overflow-hidden"
      aria-label="Animation strips drawer"
    >
      <div className="p-3.5 overflow-y-auto space-y-2.5 custom-scrollbar">
        {/* 12-Frame Strip List */}
        <div className="space-y-2">
          {strips.map((strip) => {
            const processed = processedMap[strip.id];
            const isActive = strip.id === activeStripId;

            return (
              <div key={strip.id} className="relative group">
                <button
                  type="button"
                  onClick={() => onSelectStrip(strip.id)}
                  title={strip.name}
                  className={`w-full block rounded-lg overflow-hidden transition-all duration-150 bg-[#0e0e0d] ${
                    isActive
                      ? 'ring-[1.5px] ring-[#d4b46a] shadow-[0_0_16px_rgba(212,180,106,0.22)]'
                      : 'ring-1 ring-white/[0.08] hover:ring-white/25 opacity-90 hover:opacity-100'
                  }`}
                >
                  {processed ? (
                    <img
                      src={processed.thumbnailDataUrl}
                      alt={strip.name}
                      className="w-full h-[28px] object-contain bg-[#0e0e0d] block"
                      draggable={false}
                    />
                  ) : (
                    <div className="w-full h-[28px] animate-pulse bg-stone-800/70" />
                  )}
                </button>

                {strip.modelVersion && (
                  <span
                    title={`Generated with ${strip.modelVersion}`}
                    className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-1.5 bottom-0.5 rounded bg-black/80 px-1 py-[1px] text-[9px] font-mono text-[#e6cfa0]/90 border border-white/10"
                  >
                    {strip.modelVersion}
                  </span>
                )}

                <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity absolute right-1 top-1/2 -translate-y-1/2 flex items-center gap-1">
                  {processed && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleStartRemix(strip);
                      }}
                      title={`Remix / fix ${strip.name} with Gemini`}
                      aria-label={`Remix ${strip.name}`}
                      className="w-5 h-5 rounded-full bg-black/80 text-stone-300 hover:text-[#e6cfa0] flex items-center justify-center border border-white/15"
                    >
                      <Sparkles className="w-2.5 h-2.5" />
                    </button>
                  )}

                  {!strip.isPreset && (
                    <>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onEditStripCrop(strip);
                        }}
                        title={`Adjust grid & crop for ${strip.name}`}
                        aria-label={`Crop ${strip.name}`}
                        className="w-5 h-5 rounded-full bg-black/80 text-stone-300 hover:text-[#e6cfa0] flex items-center justify-center border border-white/15"
                      >
                        <SlidersHorizontal className="w-2.5 h-2.5" />
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteCustomStrip(strip.id);
                        }}
                        title="Delete custom strip"
                        aria-label={`Delete ${strip.name}`}
                        className="w-5 h-5 rounded-full bg-black/80 text-stone-300 hover:text-red-300 flex items-center justify-center border border-white/15"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* + / × Toggle Button */}
        <div className="flex justify-center pt-0.5">
          <button
            type="button"
            onClick={() => setGeneratorExpanded((v) => !v)}
            title={
              generatorExpanded
                ? 'Close custom generator'
                : 'Create custom animation'
            }
            className="w-7 h-7 rounded-full border border-white/[0.14] bg-white/[0.05] hover:bg-white/[0.12] text-stone-200 flex items-center justify-center transition-colors"
          >
            {generatorExpanded ? (
              <X className="w-3.5 h-3.5" />
            ) : (
              <Plus className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        {/* Inline Custom Animation Generator Panel */}
        {generatorExpanded && (
          <div className="pt-1.5 space-y-2.5 border-t border-white/[0.08]">
            {!settings.apiKey.trim() && (
              <div className="rounded-lg border border-[#d4b46a]/25 bg-[#d4b46a]/[0.08] px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] text-stone-300">
                <span className="inline-flex items-center gap-1.5 truncate">
                  <KeyRound className="w-3 h-3 text-[#d4b46a] shrink-0" />
                  <span className="truncate">Add a Gemini API key to generate</span>
                </span>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="shrink-0 text-[#e6cfa0] hover:underline font-medium"
                >
                  Open Settings
                </button>
              </div>
            )}

            {remixTarget && (
              <div className="rounded-lg border border-[#d4b46a]/30 bg-white/[0.04] px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] text-stone-200">
                <span className="inline-flex items-center gap-1.5 truncate">
                  <Sparkles className="w-3 h-3 text-[#d4b46a] shrink-0" />
                  <span className="truncate">
                    Remixing: <strong>{remixTarget.name}</strong>
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setRemixTarget(null)}
                  className="text-stone-400 hover:text-white shrink-0"
                  title="Exit remix mode"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}

            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={
                remixTarget
                  ? 'Describe what to fix or change (e.g., "fix frame 5 jump")'
                  : 'What would you like to animate?'
              }
              rows={3}
              disabled={isGenerating}
              className="w-full resize-none rounded-xl bg-[#0e0e0d]/90 border border-white/[0.1] focus:border-[#d4b46a]/70 focus:outline-none px-3 py-2.5 text-xs text-stone-100 placeholder:text-stone-500 leading-relaxed"
            />

            {/* Reference Image Button / Chip */}
            <div className="flex items-center justify-between gap-2">
              <input
                ref={refInputRef}
                type="file"
                accept="image/*"
                onChange={handleRefFileChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={isGenerating}
                onClick={() => refInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 text-[11px] text-stone-400 hover:text-stone-200 transition-colors disabled:opacity-50"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                <span>Add reference image</span>
              </button>

              {referenceImage && (
                <div className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] border border-white/[0.1] pl-1 pr-2 py-0.5 max-w-[145px]">
                  <img
                    src={referenceImage.dataUrl}
                    alt="Reference"
                    className="w-4 h-4 rounded-full object-cover shrink-0"
                  />
                  <span className="text-[10px] text-stone-300 truncate">
                    {referenceImage.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => setReferenceImage(null)}
                    className="text-stone-400 hover:text-stone-100"
                    title="Remove reference image"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>

            {/* Style hint when reference image is attached */}
            {!remixTarget &&
              referenceImage &&
              settings.stylePreset !== 'match-reference' && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-[10px] text-stone-400">
                  <span>Keep original reference look?</span>
                  <button
                    type="button"
                    onClick={() => onQuickSetStylePreset('match-reference')}
                    className="text-[#e6cfa0] hover:underline font-medium shrink-0"
                  >
                    Switch style to Match Reference
                  </button>
                </div>
              )}

            {/* Bottom Action Row: Upload strip | Cancel | Generate */}
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <input
                ref={uploadInputRef}
                type="file"
                accept="image/*"
                onChange={handleStripFileChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={isGenerating}
                onClick={() => uploadInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 text-[11px] text-stone-300 hover:text-white transition-colors disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload strip</span>
              </button>

              <div className="flex items-center gap-1.5">
                {isGenerating && (
                  <button
                    type="button"
                    onClick={onCancelGeneration}
                    className="px-3 py-1.5 rounded-full text-[11px] font-medium bg-white/[0.08] hover:bg-white/[0.14] text-stone-200 border border-white/[0.1] transition-colors"
                  >
                    Cancel
                  </button>
                )}

                <button
                  type="button"
                  disabled={!prompt.trim() || isGenerating}
                  onClick={handleGenerateClick}
                  className={`px-3.5 py-1.5 rounded-full text-[11px] font-medium transition-all ${
                    isGenerating
                      ? 'bg-[#e6cfa0]/35 text-stone-300 cursor-wait'
                      : 'bg-[#e6cfa0] hover:bg-[#edd9b1] text-[#161512] disabled:opacity-40 disabled:cursor-not-allowed'
                  }`}
                >
                  {isGenerating
                    ? remixTarget
                      ? 'Remixing...'
                      : 'Generating...'
                    : remixTarget
                    ? 'Remix Loop'
                    : 'Generate'}
                </button>
              </div>
            </div>

            {/* Generation Status / Error Box */}
            {isGenerating && (
              <div className="rounded-lg border border-white/[0.09] bg-[#0e0e0d]/90 px-2.5 py-2 text-[11px] text-stone-400 flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#d4b46a] animate-pulse shrink-0" />
                <span className="truncate">
                  Generating 12-frame loop with {settings.modelId}...
                </span>
              </div>
            )}

            {generationState.status === 'error' && generationState.message && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-950/30 px-2.5 py-2 text-[11px] text-amber-200/90 space-y-1">
                <p className="leading-snug">{generationState.message}</p>
                {!settings.apiKey.trim() && (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="underline text-[#e6cfa0] hover:text-white text-[11px]"
                  >
                    Open Settings to add Gemini API key
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Footer: Branding + Settings + Print Kit */}
        <div className="pt-2 border-t border-white/[0.08] space-y-2.5">
          <div className="flex items-center justify-between text-[11px] text-stone-500">
            <span>Powered by Google Gemini</span>
            <button
              type="button"
              onClick={onOpenSettings}
              className="text-stone-400 hover:text-stone-100 transition-colors"
            >
              Settings
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenPrintKit}
            className="w-full py-2 px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.1] text-xs font-medium text-stone-200 flex items-center justify-center gap-2 transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-[#d4b46a]" />
            <span>Download 3D &amp; DIY print kit</span>
          </button>
        </div>
      </div>
    </aside>
  );
}

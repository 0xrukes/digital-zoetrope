import { useState } from 'react';
import { Eye, EyeOff, X } from 'lucide-react';
import { AppSettings, ImageSizeOption, StylePreset } from '../types';
import { MODEL_PRESETS } from '../lib/geminiApi';

interface SettingsModalProps {
  isOpen: boolean;
  settings: AppSettings;
  onSave: (next: AppSettings) => void;
  onClose: () => void;
}

const STYLE_OPTIONS: ReadonlyArray<{ id: StylePreset; label: string }> = [
  { id: 'match-reference', label: 'Match Reference / 3D Studio' },
  { id: 'woodcut', label: 'Vintage Woodcut Etching' },
  { id: 'ink-silhouette', label: 'Victorian Ink Silhouette' },
  { id: 'botanical-plate', label: 'Natural-History Lithograph' },
  { id: 'cinematic-sketch', label: 'Charcoal & Ochre Study' },
];

export function SettingsModal({
  isOpen,
  settings,
  onSave,
  onClose,
}: SettingsModalProps) {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [showKey, setShowKey] = useState(false);

  if (!isOpen) return null;

  const isPresetModel = MODEL_PRESETS.some((m) => m.id === draft.modelId);

  const handleApply = () => {
    onSave(draft);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Zoetrope & Nano Banana 3 Settings"
        className="w-full max-w-md rounded-2xl border border-white/[0.12] bg-[#161614]/95 text-stone-200 shadow-[0_24px_80px_rgba(0,0,0,0.75)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <div>
            <h2 className="text-sm font-semibold text-stone-100">
              Zoetrope &amp; Nano Banana 3 Settings
            </h2>
            <p className="text-[11px] text-stone-400 mt-0.5">
              Configure Gemini image generation and playback options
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

        <div className="p-5 space-y-4 text-xs">
          {/* API Key */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="font-medium text-stone-300">
                Gemini API Key
              </label>
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noreferrer"
                className="text-[11px] text-[#d4b46a] hover:underline"
              >
                Get key in Google AI Studio
              </a>
            </div>
            <div className="relative">
              <input
                type={showKey ? 'text' : 'password'}
                value={draft.apiKey}
                onChange={(e) =>
                  setDraft({ ...draft, apiKey: e.target.value })
                }
                placeholder="AIza..."
                className="w-full rounded-xl bg-[#0e0e0d] border border-white/[0.1] focus:border-[#d4b46a]/70 focus:outline-none px-3 py-2 pr-9 text-stone-100 placeholder:text-stone-600"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-200"
                title={showKey ? 'Hide API key' : 'Show API key'}
              >
                {showKey ? (
                  <EyeOff className="w-3.5 h-3.5" />
                ) : (
                  <Eye className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          {/* Model ID */}
          <div className="space-y-1.5">
            <label className="font-medium text-stone-300 block">
              Image Model ID
            </label>
            <select
              value={isPresetModel ? draft.modelId : '__custom__'}
              onChange={(e) => {
                if (e.target.value !== '__custom__') {
                  setDraft({ ...draft, modelId: e.target.value });
                }
              }}
              className="w-full rounded-xl bg-[#0e0e0d] border border-white/[0.1] focus:border-[#d4b46a]/70 focus:outline-none px-3 py-2 text-stone-100"
            >
              {MODEL_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label} ({preset.id})
                </option>
              ))}
              {!isPresetModel && (
                <option value="__custom__">Custom ({draft.modelId})</option>
              )}
            </select>
            <input
              type="text"
              value={draft.modelId}
              onChange={(e) =>
                setDraft({ ...draft, modelId: e.target.value })
              }
              placeholder="gemini-nano-banana-3"
              className="w-full rounded-xl bg-[#0e0e0d] border border-white/[0.08] focus:border-[#d4b46a]/70 focus:outline-none px-3 py-1.5 text-[11px] font-mono text-stone-300"
            />
          </div>

          {/* Resolution & Style Row */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="font-medium text-stone-300 block">
                Native Resolution
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {(['1K', '2K'] as ImageSizeOption[]).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setDraft({ ...draft, imageSize: sz })}
                    className={`py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                      draft.imageSize === sz
                        ? 'border-[#d4b46a] bg-[#d4b46a]/15 text-[#e6cfa0]'
                        : 'border-white/[0.1] bg-[#0e0e0d] text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-medium text-stone-300 block">
                Illustration Style
              </label>
              <select
                value={draft.stylePreset}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    stylePreset: e.target.value as StylePreset,
                  })
                }
                className="w-full rounded-xl bg-[#0e0e0d] border border-white/[0.1] focus:border-[#d4b46a]/70 focus:outline-none px-2.5 py-1.5 text-stone-100"
              >
                {STYLE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Seam Inset & Strobe Sync */}
          <div className="space-y-3 pt-1 border-t border-white/[0.08]">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-medium text-stone-300">
                  Cell Edge Trim ({(draft.cellInset * 100).toFixed(1)}%)
                </div>
                <div className="text-[11px] text-stone-500">
                  Trims faint grid seams when slicing 4×3 sprite sheets
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={0.06}
                step={0.005}
                value={draft.cellInset}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    cellInset: parseFloat(e.target.value),
                  })
                }
                className="w-24 accent-[#d4b46a]"
              />
            </div>

            <label className="flex items-center justify-between cursor-pointer">
              <div>
                <div className="font-medium text-stone-300">
                  3D Strobe Step Sync
                </div>
                <div className="text-[11px] text-stone-500">
                  Locks drum angle to 12-slit shutter steps in 3D view
                </div>
              </div>
              <input
                type="checkbox"
                checked={draft.strobeSync}
                onChange={(e) =>
                  setDraft({ ...draft, strobeSync: e.target.checked })
                }
                className="w-4 h-4 accent-[#d4b46a] rounded"
              />
            </label>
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
            onClick={handleApply}
            className="px-4 py-1.5 rounded-full text-xs font-medium bg-[#e6cfa0] hover:bg-[#edd9b1] text-[#161512]"
          >
            Save Settings
          </button>
        </div>
      </div>
    </div>
  );
}

export type ViewMode = '3d' | '2d';
export type LightingTheme = 'light' | 'dark';
export type StripLayout = 'grid-4x3' | 'horizontal-12x1' | 'grid-6x2';
export type ImageSizeOption = '1K' | '2K';
export type StylePreset =
  | 'match-reference'
  | 'woodcut'
  | 'ink-silhouette'
  | 'botanical-plate'
  | 'cinematic-sketch';

export interface ZoetropeStrip {
  id: string;
  name: string;
  sourceUrl: string;
  layout?: StripLayout;
  isPreset: boolean;
  cellInset?: number;
  prompt?: string;
  modelVersion?: string;
  createdAt: number;
}

export interface ProcessedStrip {
  id: string;
  frames: HTMLCanvasElement[];
  stripCanvas: HTMLCanvasElement;
  thumbnailDataUrl: string;
  frameSize: number;
}

export interface AppSettings {
  apiKey: string;
  modelId: string;
  imageSize: ImageSizeOption;
  stylePreset: StylePreset;
  strobeSync: boolean;
  cellInset: number;
}

export interface GenerationState {
  status: 'idle' | 'generating' | 'error';
  message?: string;
}

export interface ReferenceImageData {
  name: string;
  dataUrl: string;
  mimeType: string;
  base64: string;
}

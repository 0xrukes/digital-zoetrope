import { AppSettings, ReferenceImageData, StylePreset } from '../types';

export const MODEL_PRESETS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'gemini-nano-banana-3', label: 'Nano Banana 3 (Default)' },
  { id: 'gemini-3.1-flash-image-preview', label: 'Gemini 3.1 Flash Image' },
  { id: 'gemini-3-pro-image-preview', label: 'Gemini 3 Pro Image' },
];

const STYLE_DESCRIPTIONS: Record<StylePreset, string> = {
  woodcut:
    'cohesive vintage natural-history woodcut and copperplate etching illustration style with crisp ink cross-hatching and warm muted highlights against a textured deep charcoal night background (#111214)',
  'ink-silhouette':
    'classic Victorian zoetrope high-contrast sepia-charcoal ink silhouette illustration on a softly textured warm aged cream parchment background (#E8E1CC)',
  'botanical-plate':
    '19th-century hand-colored lithograph natural-history plate with delicate ink outlines and muted mineral pigments on aged cream paper',
  'cinematic-sketch':
    'expressive charcoal and warm ochre gouache animation study on dark matte textured paper',
};

export function buildZoetropePrompt(
  userPrompt: string,
  stylePreset: StylePreset,
  hasReferenceImage: boolean
): string {
  const styleDesc = STYLE_DESCRIPTIONS[stylePreset];
  const refNote = hasReferenceImage
    ? 'Use the provided reference image as the primary visual and character design guide, preserving its identity and palette across every frame. '
    : '';

  return [
    `Create an exact 4:3 aspect ratio 12-frame zoetrope animation sprite sheet depicting: ${userPrompt.trim()}.`,
    refNote,
    'STRICT LAYOUT SPECIFICATION:',
    '- Divide the entire 4:3 canvas edge-to-edge into an exact 4 columns by 3 rows grid of 12 equal square animation frames.',
    '- Sequence order is strictly left-to-right, top-to-bottom (row 1: frames 1-4, row 2: frames 5-8, row 3: frames 9-12).',
    '- ZERO borders, ZERO dividing grid lines, ZERO margins, ZERO gutters, ZERO frame numbers, ZERO text or labels.',
    '- Maintain a locked fixed camera angle, identical horizon height, identical ground plane, and consistent subject scale across all 12 frames.',
    '- Seamless cyclical loop: frame 12 must transition smoothly and continuously back into frame 1 with clear progressive motion across every step.',
    `VISUAL STYLE: ${styleDesc}.`,
  ]
    .filter(Boolean)
    .join('\n');
}

interface GeneratePart {
  text?: string;
  inlineData?: {
    mimeType?: string;
    data?: string;
  };
}

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: GeneratePart[];
    };
    finishReason?: string;
  }>;
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

export async function generateZoetropeStrip(params: {
  prompt: string;
  referenceImage?: ReferenceImageData | null;
  settings: AppSettings;
  signal?: AbortSignal;
}): Promise<{ dataUrl: string; modelText?: string }> {
  const { prompt, referenceImage, settings, signal } = params;
  const apiKey = settings.apiKey.trim();

  if (!apiKey) {
    throw new Error(
      'Missing Gemini API key. Open Settings to enter your API key from Google AI Studio.'
    );
  }

  const modelId = settings.modelId.trim() || 'gemini-nano-banana-3';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    modelId
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const parts: Array<
    | { text: string }
    | { inlineData: { mimeType: string; data: string } }
  > = [];

  if (referenceImage) {
    parts.push({
      inlineData: {
        mimeType: referenceImage.mimeType,
        data: referenceImage.base64,
      },
    });
  }

  parts.push({
    text: buildZoetropePrompt(prompt, settings.stylePreset, Boolean(referenceImage)),
  });

  // Note: Do NOT include temperature, topP, topK, or seed for gemini-nano-banana-3
  // because sampling parameters trigger INVALID_ARGUMENT errors on the model.
  const payload = {
    contents: [
      {
        role: 'user',
        parts,
      },
    ],
    generationConfig: {
      responseModalities: ['TEXT', 'IMAGE'],
      imageConfig: {
        aspectRatio: '4:3',
        imageSize: settings.imageSize || '2K',
      },
    },
  };

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
    signal,
  });

  const data = (await response.json().catch(() => ({}))) as GeminiResponse;

  if (!response.ok) {
    const apiMsg = data?.error?.message || `HTTP ${response.status} ${response.statusText}`;
    throw new Error(`Gemini API error (${modelId}): ${apiMsg}`);
  }

  const candidateParts = data?.candidates?.[0]?.content?.parts ?? [];
  let imagePart: GeneratePart['inlineData'] | undefined;
  let modelText = '';

  for (const part of candidateParts) {
    if (part.inlineData?.data && part.inlineData.mimeType?.startsWith('image/')) {
      imagePart = part.inlineData;
      break;
    }
    if (part.text) {
      modelText += part.text + '\n';
    }
  }

  if (!imagePart?.data || !imagePart.mimeType) {
    const reason = data?.candidates?.[0]?.finishReason;
    throw new Error(
      `Model ${modelId} did not return an image${reason ? ` (finishReason: ${reason})` : ''}.`
    );
  }

  return {
    dataUrl: `data:${imagePart.mimeType};base64,${imagePart.data}`,
    modelText: modelText.trim() || undefined,
  };
}

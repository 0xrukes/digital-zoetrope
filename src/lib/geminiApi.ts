import { AppSettings, ReferenceImageData, StylePreset } from '../types';

export const MODEL_PRESETS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'gemini-nano-banana-3', label: 'Nano Banana 3 (Default)' },
  { id: 'gemini-3.1-flash-image-preview', label: 'Gemini 3.1 Flash Image' },
  { id: 'gemini-3-pro-image-preview', label: 'Gemini 3 Pro Image' },
];

const STYLE_DESCRIPTIONS: Record<StylePreset, string> = {
  'match-reference':
    'preserve the exact visual aesthetic, materials, textures, and color palette of the reference image (or use a crisp 3D studio render look if no reference is provided) against a clean uniform deep charcoal background (#141518) with soft studio lighting',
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
  const styleDesc =
    stylePreset === 'match-reference' && hasReferenceImage
      ? 'preserve the exact 3D, photographic, or illustrated aesthetic, character design, materials, and color palette of the provided reference image (do NOT convert it to a woodcut or sketch) against a clean uniform deep charcoal background (#141518) with soft studio lighting'
      : STYLE_DESCRIPTIONS[stylePreset];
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

export function buildZoetropeRemixPrompt(
  editInstructions: string,
  originalPrompt?: string
): string {
  const origLine = originalPrompt?.trim()
    ? `Original animation subject: ${originalPrompt.trim()}.`
    : '';

  return [
    'Edit and refine the provided 4:3 12-frame zoetrope animation sprite sheet according to these instructions:',
    editInstructions.trim(),
    origLine,
    'STRICT PRESERVATION & LAYOUT RULES:',
    '- Preserve the subject identity, visual style, color palette, locked camera angle, ground plane, and scale unless explicitly asked to change them.',
    '- Keep the exact 4 columns by 3 rows edge-to-edge grid of 12 equal square frames (row 1: frames 1-4, row 2: frames 5-8, row 3: frames 9-12).',
    '- ZERO borders, ZERO dividing grid lines, ZERO margins, ZERO gutters, ZERO frame numbers, ZERO text.',
    '- Ensure smooth progressive motion and a seamless cyclical loop where frame 12 transitions cleanly back into frame 1.',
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
  modelVersion?: string;
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

export interface RemixSourceData {
  mimeType: string;
  base64: string;
  originalPrompt?: string;
}

export async function generateZoetropeStrip(params: {
  prompt: string;
  referenceImage?: ReferenceImageData | null;
  remixSource?: RemixSourceData | null;
  settings: AppSettings;
  signal?: AbortSignal;
}): Promise<{ dataUrl: string; modelText?: string; modelVersion: string }> {
  const { prompt, referenceImage, remixSource, settings, signal } = params;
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

  if (remixSource) {
    parts.push({
      inlineData: {
        mimeType: remixSource.mimeType,
        data: remixSource.base64,
      },
    });
  }

  if (referenceImage) {
    parts.push({
      inlineData: {
        mimeType: referenceImage.mimeType,
        data: referenceImage.base64,
      },
    });
  }

  parts.push({
    text: remixSource
      ? buildZoetropeRemixPrompt(prompt, remixSource.originalPrompt)
      : buildZoetropePrompt(prompt, settings.stylePreset, Boolean(referenceImage)),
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
    modelVersion: data?.modelVersion || modelId,
  };
}

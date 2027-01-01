import {
  DEFAULT_FAST_MODEL,
  resolveModelRoute,
  type AiAction,
  type AiModelTier,
} from './modelRouter';

export interface GeminiInlineMedia {
  mimeType: string;
  data: string;
}

export interface GeminiUsageMetadata {
  promptTokenCount: number;
  candidatesTokenCount: number;
  totalTokenCount: number;
  cachedContentTokenCount?: number;
}

export interface GeminiCallOptions {
  systemInstruction: string;
  prompt: string;
  pdfBase64?: string;
  inlineMedia?: GeminiInlineMedia;
  expectJson?: boolean;
  /** 명시 시 환경변수/라우터 대신 해당 모델 직접 사용 */
  model?: string;
  /** 작업 유형을 전달하면 modelRouter가 티어·토큰 상한·temperature를 자동 선택 */
  action?: AiAction;
  quizLevel?: 1 | 2 | 3;
  preferPrecision?: boolean;
  maxOutputTokens?: number;
  temperature?: number;
}

export interface GeminiCallResult {
  text: string;
  model: string;
  requestedTier: AiModelTier;
  effectiveTier: AiModelTier;
  fallbackUsed: boolean;
  usage: GeminiUsageMetadata;
}

function readPositiveInt(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.round(value)
    : 0;
}

export async function callGeminiWithUsage({
  systemInstruction,
  prompt,
  pdfBase64,
  inlineMedia,
  expectJson = false,
  model: explicitModel,
  action,
  quizLevel,
  preferPrecision,
  maxOutputTokens,
  temperature,
}: GeminiCallOptions): Promise<GeminiCallResult> {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    throw new Error('GEMINI_API_KEY 환경변수가 설정되지 않았습니다.');
  }

  const route = action
    ? resolveModelRoute({ action, quizLevel, preferPrecision })
    : {
        requestedTier: 'fast' as AiModelTier,
        effectiveTier: 'fast' as AiModelTier,
        fallbackUsed: false,
        model: process.env.GEMINI_MODEL || DEFAULT_FAST_MODEL,
        maxOutputTokens: 2048,
        temperature: 0.3,
        reason: '기본 모델 사용',
      };

  const resolvedModel = explicitModel?.trim() || route.model;
  const resolvedMaxTokens = maxOutputTokens ?? route.maxOutputTokens;
  const resolvedTemperature = temperature ?? route.temperature;

  const parts: Array<Record<string, unknown>> = [];

  if (inlineMedia?.data && inlineMedia?.mimeType) {
    parts.push({
      inline_data: {
        mime_type: inlineMedia.mimeType,
        data: inlineMedia.data,
      },
    });
  } else if (pdfBase64) {
    parts.push({
      inline_data: {
        mime_type: 'application/pdf',
        data: pdfBase64,
      },
    });
  }

  parts.push({ text: prompt });

  const body = {
    system_instruction: {
      parts: [{ text: systemInstruction }],
    },
    contents: [
      {
        role: 'user',
        parts,
      },
    ],
    generationConfig: {
      temperature: resolvedTemperature,
      maxOutputTokens: resolvedMaxTokens,
      ...(expectJson ? { responseMimeType: 'application/json' } : {}),
    },
  };

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${resolvedModel}:generateContent?key=${apiKey}`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini API 오류 (${res.status}): ${errText}`);
  }

  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;

  if (!text) {
    throw new Error('Gemini API로부터 빈 응답을 받았습니다.');
  }

  const rawUsage = data?.usageMetadata;
  const promptTokenCount = readPositiveInt(rawUsage?.promptTokenCount);
  const candidatesTokenCount = readPositiveInt(rawUsage?.candidatesTokenCount);
  const totalTokenCount =
    readPositiveInt(rawUsage?.totalTokenCount) || promptTokenCount + candidatesTokenCount;
  const cachedContentTokenCount =
    typeof rawUsage?.cachedContentTokenCount === 'number'
      ? readPositiveInt(rawUsage.cachedContentTokenCount)
      : undefined;

  return {
    text,
    model: resolvedModel,
    requestedTier: route.requestedTier,
    effectiveTier: route.effectiveTier,
    fallbackUsed: route.fallbackUsed,
    usage: {
      promptTokenCount,
      candidatesTokenCount,
      totalTokenCount,
      ...(cachedContentTokenCount !== undefined ? { cachedContentTokenCount } : {}),
    },
  };
}

/** 기존 호출부와의 하위 호환을 유지하면서 내부적으로 티어/토큰 계측 경로를 사용한다. */
export async function callGemini(options: GeminiCallOptions): Promise<string> {
  const result = await callGeminiWithUsage(options);
  return result.text;
}

export function parseJsonSafe<T>(raw: string): T {
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();
  return JSON.parse(cleaned) as T;
}

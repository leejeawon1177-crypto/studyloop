export type AiAction =
  | 'analyze_goal'
  | 'generate_plan'
  | 'scaffold_tutor'
  | 'generate_quiz'
  | 'replan'
  | 'ocr_page';

export type AiModelTier = 'fast' | 'pro';

export interface ModelRouteOptions {
  action: AiAction;
  quizLevel?: 1 | 2 | 3;
  preferPrecision?: boolean;
  /** 테스트 시 process.env 대신 명시적으로 주입 가능 */
  env?: Record<string, string | undefined>;
}

export interface ModelRouteDecision {
  requestedTier: AiModelTier;
  effectiveTier: AiModelTier;
  fallbackUsed: boolean;
  model: string;
  maxOutputTokens: number;
  temperature: number;
  reason: string;
}

export const DEFAULT_FAST_MODEL = 'gemini-2.5-flash';

const ACTION_CONFIG: Record<
  AiAction,
  {
    defaultTier: AiModelTier;
    maxOutputTokens: number;
    temperature: number;
    reason: string;
  }
> = {
  analyze_goal: {
    defaultTier: 'pro',
    maxOutputTokens: 2048,
    temperature: 0.2,
    reason: '최초 1회 단원 구조화 및 핵심 개념 추출은 정확도가 중요합니다.',
  },
  ocr_page: {
    defaultTier: 'pro',
    maxOutputTokens: 2048,
    temperature: 0.1,
    reason: '스캔·수식 페이지 선별 OCR은 정밀 인식이 필요합니다.',
  },
  generate_quiz: {
    defaultTier: 'fast',
    maxOutputTokens: 1024,
    temperature: 0.3,
    reason: '기초·응용 퀴즈는 저비용 고속 모델로 처리하고 심화(Lv.3)만 상위 모델을 사용합니다.',
  },
  scaffold_tutor: {
    defaultTier: 'fast',
    maxOutputTokens: 1024,
    temperature: 0.3,
    reason: '일반 스캐폴딩 힌트는 고속 모델로 처리하고 정밀 분석 요청 시 상위 모델을 사용합니다.',
  },
  generate_plan: {
    defaultTier: 'fast',
    maxOutputTokens: 1536,
    temperature: 0.2,
    reason: '보조 로드맵 설명 생성은 고속 모델로 충분합니다.',
  },
  replan: {
    defaultTier: 'fast',
    maxOutputTokens: 1536,
    temperature: 0.2,
    reason: '재계획 사유 요약은 고속 모델로 처리하고 배정 계산은 TypeScript 엔진이 담당합니다.',
  },
};

function readTrimmedEnv(
  env: Record<string, string | undefined>,
  key: string
): string | undefined {
  const raw = env[key];
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * 작업 유형, 난이도, 사용자 정밀 분석 요청 여부에 따라 Gemini 모델과 토큰 상한을 결정한다.
 * GEMINI_MODEL_PRO 환경변수가 미설정된 경우 고속 모델(fast)로 안전하게 폴백한다.
 */
export function resolveModelRoute(options: ModelRouteOptions): ModelRouteDecision {
  const env = options.env ?? process.env;
  const config = ACTION_CONFIG[options.action];

  const fastModel =
    readTrimmedEnv(env, 'GEMINI_MODEL_FAST') ??
    readTrimmedEnv(env, 'GEMINI_MODEL') ??
    DEFAULT_FAST_MODEL;
  const proModel = readTrimmedEnv(env, 'GEMINI_MODEL_PRO');

  let requestedTier: AiModelTier = config.defaultTier;
  let reason = config.reason;

  if (options.action === 'generate_quiz' && (options.quizLevel === 3 || options.preferPrecision)) {
    requestedTier = 'pro';
    reason = 'Lv.3 심화 퀴즈 또는 정밀 출제 요청에 상위 모델을 선택합니다.';
  } else if (options.action === 'scaffold_tutor' && options.preferPrecision) {
    requestedTier = 'pro';
    reason = '사용자가 정밀 분석 모드를 선택해 상위 모델을 사용합니다.';
  }

  if (requestedTier === 'pro' && proModel) {
    return {
      requestedTier,
      effectiveTier: 'pro',
      fallbackUsed: false,
      model: proModel,
      maxOutputTokens: config.maxOutputTokens,
      temperature: config.temperature,
      reason,
    };
  }

  const fallbackUsed = requestedTier === 'pro' && !proModel;
  return {
    requestedTier,
    effectiveTier: 'fast',
    fallbackUsed,
    model: fastModel,
    maxOutputTokens: config.maxOutputTokens,
    temperature: config.temperature,
    reason: fallbackUsed
      ? `${reason} (GEMINI_MODEL_PRO 미설정으로 기본 고속 모델 사용)`
      : reason,
  };
}

/**
 * 한글·영문 혼합 텍스트의 대략적인 토큰 수를 결정론적으로 추정한다.
 * (청크 크기 제한 및 프롬프트 예산 가드레일 용도)
 */
export function estimateTokenCount(text: string): number {
  if (!text) return 0;
  let cjkChars = 0;
  let otherChars = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (
      (code >= 0xac00 && code <= 0xd7a3) ||
      (code >= 0x3130 && code <= 0x318f) ||
      (code >= 0x4e00 && code <= 0x9fff)
    ) {
      cjkChars += 1;
    } else if (!/\s/.test(ch)) {
      otherChars += 1;
    }
  }
  return Math.max(1, Math.ceil(cjkChars * 0.65 + otherChars * 0.25));
}

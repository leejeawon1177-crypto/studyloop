import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_FAST_MODEL,
  estimateTokenCount,
  resolveModelRoute,
} from '../src/lib/modelRouter.ts';
import {
  normalizeExtractedPageText,
  summarizeExtractedPages,
} from '../src/lib/pdfExtractor.ts';

test('GEMINI_MODEL_PRO 미설정 시 상위 요청 작업도 기본 고속 모델로 안전하게 폴백한다', () => {
  const env = { GEMINI_MODEL: 'gemini-2.5-flash' };
  const route = resolveModelRoute({ action: 'analyze_goal', env });

  assert.equal(route.requestedTier, 'pro');
  assert.equal(route.effectiveTier, 'fast');
  assert.equal(route.fallbackUsed, true);
  assert.equal(route.model, 'gemini-2.5-flash');
  assert.equal(route.maxOutputTokens, 2048);
});

test('GEMINI_MODEL_PRO 설정 시 작업 유형·난이도·정밀 모드에 따라 티어를 분기한다', () => {
  const env = {
    GEMINI_MODEL_FAST: 'gemini-2.5-flash',
    GEMINI_MODEL_PRO: 'gemini-2.5-pro',
  };

  const goalRoute = resolveModelRoute({ action: 'analyze_goal', env });
  assert.equal(goalRoute.effectiveTier, 'pro');
  assert.equal(goalRoute.model, 'gemini-2.5-pro');
  assert.equal(goalRoute.fallbackUsed, false);

  const ocrRoute = resolveModelRoute({ action: 'ocr_page', env });
  assert.equal(ocrRoute.effectiveTier, 'pro');
  assert.equal(ocrRoute.model, 'gemini-2.5-pro');

  const quizLv1 = resolveModelRoute({ action: 'generate_quiz', quizLevel: 1, env });
  assert.equal(quizLv1.effectiveTier, 'fast');
  assert.equal(quizLv1.model, 'gemini-2.5-flash');

  const quizLv3 = resolveModelRoute({ action: 'generate_quiz', quizLevel: 3, env });
  assert.equal(quizLv3.effectiveTier, 'pro');
  assert.equal(quizLv3.model, 'gemini-2.5-pro');

  const tutorFast = resolveModelRoute({ action: 'scaffold_tutor', env });
  assert.equal(tutorFast.effectiveTier, 'fast');
  assert.equal(tutorFast.model, 'gemini-2.5-flash');

  const tutorPro = resolveModelRoute({
    action: 'scaffold_tutor',
    preferPrecision: true,
    env,
  });
  assert.equal(tutorPro.effectiveTier, 'pro');
  assert.equal(tutorPro.model, 'gemini-2.5-pro');

  const replanRoute = resolveModelRoute({ action: 'replan', env });
  assert.equal(replanRoute.effectiveTier, 'fast');
  assert.equal(replanRoute.model, 'gemini-2.5-flash');
});

test('환경변수가 모두 비어 있으면 기본 고속 모델 상수를 사용한다', () => {
  const route = resolveModelRoute({ action: 'scaffold_tutor', env: {} });
  assert.equal(route.model, DEFAULT_FAST_MODEL);
  assert.equal(route.effectiveTier, 'fast');
  assert.equal(route.fallbackUsed, false);
});

test('estimateTokenCount는 한글·영문 혼합 텍스트의 토큰 수를 안정적으로 추정한다', () => {
  assert.equal(estimateTokenCount(''), 0);
  const koTokens = estimateTokenCount('열역학 제2법칙과 엔트로피 변화량 계산');
  const enTokens = estimateTokenCount('Clausius-Clapeyron equation for phase equilibrium');
  assert.ok(koTokens > 5 && koTokens < 40);
  assert.ok(enTokens > 5 && enTokens < 40);
});

test('normalizeExtractedPageText와 summarizeExtractedPages가 스캔 페이지를 정확히 구분한다', () => {
  const normalized = normalizeExtractedPageText('열역학   제1법칙\r\n\r\n\r\ndU = dq - dw\u0000  ');
  assert.equal(normalized, '열역학 제1법칙\n\ndU = dq - dw');

  const summary = summarizeExtractedPages([
    {
      pageNumber: 1,
      rawText:
        '열역학 제1법칙은 에너지 보존 법칙으로 닫힌 계의 내부에너지 변화량 dU = δq - δw 로 표현됩니다.',
    },
    {
      pageNumber: 2,
      rawText: '그림 2.1',
    },
  ]);

  assert.equal(summary.pages.length, 2);
  assert.equal(summary.pages[0].needsOcr, false);
  assert.equal(summary.pages[1].needsOcr, true);
  assert.deepEqual(summary.ocrCandidatePages, [2]);
  assert.equal(summary.extractionMode, 'ocr_hybrid');
});

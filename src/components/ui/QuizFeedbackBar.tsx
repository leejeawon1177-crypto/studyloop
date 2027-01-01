'use client';

import React from 'react';
import ChunkyButton from './ChunkyButton';
import MathText from '@/components/MathText';

interface QuizFeedbackBarProps {
  status: 'correct' | 'wrong' | null;
  title?: string;
  explanation?: string;
  sourceRef?: string;
  onNext: () => void;
  nextLabel?: string;
  disabled?: boolean;
}

export default function QuizFeedbackBar({
  status,
  title,
  explanation,
  sourceRef,
  onNext,
  nextLabel = '계속하기',
  disabled = false,
}: QuizFeedbackBarProps) {
  if (!status) return null;

  const isCorrect = status === 'correct';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`
        fixed inset-x-0 bottom-0 z-50 border-t-2 px-4 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))]
        pr-[calc(1rem+env(safe-area-inset-right))] pl-[calc(1rem+env(safe-area-inset-left))]
        shadow-[0_-8px_24px_rgba(15,23,42,0.12)] transition-all
        ${isCorrect ? 'border-[#A5E870] bg-[#D7FFB8]' : 'border-[#FFB2B2] bg-[#FFDFE0]'}
      `}
    >
      <div className="mx-auto flex max-w-3xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <div
            className={`
              flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-lg font-extrabold text-white
              ${isCorrect ? 'bg-[#58CC02]' : 'bg-[#FF4B4B]'}
            `}
          >
            {isCorrect ? '✓' : '✕'}
          </div>
          <div className="min-w-0 flex-1">
            <p
              className={`text-base font-extrabold ${
                isCorrect ? 'text-[#46A302]' : 'text-[#EA2B2B]'
              }`}
            >
              {title ?? (isCorrect ? '정답입니다!' : '아쉽네요, 다시 확인해 보세요')}
            </p>
            {explanation && (
              <div
                className={`mt-1 max-h-28 overflow-y-auto pr-1 text-sm font-medium ${
                  isCorrect ? 'text-[#3B8702]' : 'text-[#C81E1E]'
                }`}
              >
                <MathText content={explanation} />
              </div>
            )}
            {sourceRef && (
              <p
                className={`mt-1 text-[11px] font-semibold ${
                  isCorrect ? 'text-[#3B8702]/90' : 'text-[#C81E1E]/90'
                }`}
              >
                ※ AI 해설 출처({sourceRef})를 원문과 교차 확인하세요.
              </p>
            )}
          </div>
        </div>

        <ChunkyButton
          type="button"
          variant={isCorrect ? 'primary' : 'danger'}
          size="md"
          onClick={onNext}
          disabled={disabled}
          className="w-full shrink-0 sm:w-auto sm:min-w-36"
        >
          {nextLabel}
        </ChunkyButton>
      </div>
    </div>
  );
}
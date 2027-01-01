'use client';

import React from 'react';
import ChunkyButton from './ChunkyButton';

interface QuizFeedbackBarProps {
  status: 'correct' | 'wrong' | null;
  title?: string;
  explanation?: string;
  onNext: () => void;
  nextLabel?: string;
}

export default function QuizFeedbackBar({
  status,
  title,
  explanation,
  onNext,
  nextLabel = '계속하기',
}: QuizFeedbackBarProps) {
  if (!status) return null;

  const isCorrect = status === 'correct';

  return (
    <div
      className={`
        fixed inset-x-0 bottom-0 z-50 border-t-2 px-4 py-5 shadow-lg transition-all
        ${isCorrect ? 'border-[#A5E870] bg-[#D7FFB8]' : 'border-[#FFB2B2] bg-[#FFDFE0]'}
      `}
    >
      <div className="mx-auto flex max-w-2xl flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div
            className={`
              flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-lg font-extrabold text-white
              ${isCorrect ? 'bg-[#58CC02]' : 'bg-[#FF4B4B]'}
            `}
          >
            {isCorrect ? '✓' : '✕'}
          </div>
          <div>
            <p
              className={`text-base font-extrabold ${
                isCorrect ? 'text-[#46A302]' : 'text-[#EA2B2B]'
              }`}
            >
              {title ?? (isCorrect ? '정답입니다!' : '아쉽네요, 다시 확인해 보세요')}
            </p>
            {explanation && (
              <p
                className={`mt-0.5 text-sm font-medium ${
                  isCorrect ? 'text-[#3B8702]' : 'text-[#C81E1E]'
                }`}
              >
                {explanation}
              </p>
            )}
          </div>
        </div>

        <ChunkyButton
          variant={isCorrect ? 'primary' : 'danger'}
          size="md"
          onClick={onNext}
          className="sm:w-36"
          fullWidth
        >
          {nextLabel}
        </ChunkyButton>
      </div>
    </div>
  );
}
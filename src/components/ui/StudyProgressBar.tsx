'use client';

import React from 'react';

interface StudyProgressBarProps {
  current: number;
  total: number;
  streak?: number;
  label?: string;
}

export default function StudyProgressBar({
  current,
  total,
  streak,
  label,
}: StudyProgressBarProps) {
  const safeTotal = Math.max(total, 1);
  const percent = Math.min(100, Math.max(0, Math.round((current / safeTotal) * 100)));

  return (
    <div className="flex w-full items-center gap-3">
      {label && (
        <span className="shrink-0 text-xs font-extrabold text-slate-500">
          {label}
        </span>
      )}

      {/* 진행률 바 */}
      <div className="relative h-4 flex-1 overflow-hidden rounded-full bg-slate-200">
        <div
          className="relative h-full rounded-full bg-[#58CC02] transition-all duration-500 ease-out"
          style={{ width: `${Math.max(percent, percent > 0 ? 8 : 0)}%` }}
        >
          {/* 듀오링고 스타일 상단 광택 하이라이트 */}
          <div className="mx-2 mt-1 h-1 rounded-full bg-white/30" />
        </div>
      </div>

      {/* 진행 수치 */}
      <span className="shrink-0 text-xs font-extrabold text-slate-600 tabular-nums">
        {current}/{total}
      </span>

      {/* 연속 학습 스트릭 */}
      {typeof streak === 'number' && (
        <div className="flex shrink-0 items-center gap-1 rounded-xl border-2 border-[#FFD8A8] bg-[#FFF4E6] px-2.5 py-1 text-xs font-extrabold text-[#FF9600]">
          <span>🔥</span>
          <span className="tabular-nums">{streak}</span>
        </div>
      )}
    </div>
  );
}
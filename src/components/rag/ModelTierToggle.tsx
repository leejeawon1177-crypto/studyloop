'use client';

import React from 'react';
import type { AiModelTier } from '@/lib/modelRouter';
import ChunkyButton from '@/components/ui/ChunkyButton';
import type { DailyAiQuotaSummary } from './ragUiTypes';

export interface ModelTierToggleProps {
  /** 현재 선택된 요청 모드 ('fast': 기본 고속, 'pro': 정밀 분석) */
  tier: AiModelTier;
  onChange: (nextTier: AiModelTier) => void;
  quota?: DailyAiQuotaSummary;
  disabled?: boolean;
}

export default function ModelTierToggle({
  tier,
  onChange,
  quota,
  disabled = false,
}: ModelTierToggleProps) {
  const proLimitReached =
    quota?.proDailyLimit !== undefined &&
    quota.proUsedToday !== undefined &&
    quota.proUsedToday >= quota.proDailyLimit;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-slate-200 bg-slate-50 px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-extrabold text-slate-800">
          AI 분석 모드:{' '}
          <span className={tier === 'pro' ? 'text-[#6D28D9]' : 'text-[#1899D6]'}>
            {tier === 'pro' ? '정밀 분석 (Pro)' : '빠른 학습 (Flash)'}
          </span>
        </p>
        <p className="text-[10px] text-slate-500">
          {tier === 'pro'
            ? '복잡한 수식 유도·심화 문제에 상위 모델을 우선 사용합니다.'
            : '일상적인 힌트·퀴즈를 빠르고 적은 토큰으로 처리합니다.'}
          {quota && (
            <span className="ml-1 font-bold text-slate-600 tabular-nums">
              · 오늘 {quota.usedToday}
              {quota.dailyLimit !== undefined ? `/${quota.dailyLimit}회` : '회'}
            </span>
          )}
        </p>
      </div>

      <div className="flex items-center gap-1.5" role="group" aria-label="AI 분석 모드 선택">
        <ChunkyButton
          type="button"
          variant={tier === 'fast' ? 'secondary' : 'outline'}
          size="sm"
          disabled={disabled}
          aria-pressed={tier === 'fast'}
          onClick={() => onChange('fast')}
          className="px-2.5 py-1.5 text-[11px] max-md:min-h-11"
        >
          ⚡ 빠른 학습
        </ChunkyButton>
        <ChunkyButton
          type="button"
          variant={tier === 'pro' ? 'primary' : 'outline'}
          size="sm"
          disabled={disabled || proLimitReached}
          aria-pressed={tier === 'pro'}
          onClick={() => onChange('pro')}
          className="px-2.5 py-1.5 text-[11px] max-md:min-h-11"
        >
          🎯 정밀 분석
        </ChunkyButton>
      </div>
    </div>
  );
}

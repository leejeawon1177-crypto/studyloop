'use client';

import React, { useState } from 'react';
import type { AgentState } from '@/types/agent';
import type { DayBudget, Exam } from '@/lib/planner';
import type { StoredPlan } from '@/lib/planStore';
import ChunkyButton from '@/components/ui/ChunkyButton';

export interface NotificationPrivacyViewProps {
  activeCourse: AgentState;
  courses: readonly AgentState[];
  dailyBaseMinutes: number;
  plannerDays: readonly DayBudget[];
  exams: readonly Exam[];
  activePlan: StoredPlan | null;
  userEmail: string | null;
  saveBadgeText: string;
  onUpdateWebhookUrl: (url: string) => void;
  onSendReminder: () => void;
  onOpenAuth: () => void;
  onLogout: () => void;
  onResetCurrentCourse: () => void;
}

export default function NotificationPrivacyView({
  activeCourse,
  courses,
  dailyBaseMinutes,
  plannerDays,
  exams,
  activePlan,
  userEmail,
  saveBadgeText,
  onUpdateWebhookUrl,
  onSendReminder,
  onOpenAuth,
  onLogout,
  onResetCurrentCourse,
}: NotificationPrivacyViewProps) {
  const [exportNotice, setExportNotice] = useState('');

  const handleExportBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      app: 'StudyLoop',
      courses,
      studySettings: {
        dailyBaseMinutes,
        days: plannerDays,
        exams,
      },
      activePlan,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `studyloop-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setExportNotice('현재 학습 데이터 백업 파일(JSON)을 다운로드했습니다.');
  };

  return (
    <div className="space-y-6">
      {/* 학습 리마인드 알림 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 max-md:p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">학습 리마인드 알림</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              오늘 남은 미션과 연속 학습 일수를 브라우저 알림 또는 Discord Webhook으로 전송합니다.
            </p>
          </div>
          <ChunkyButton
            type="button"
            variant="secondary"
            size="sm"
            onClick={onSendReminder}
            className="max-md:w-full"
          >
            리마인드 테스트 발송
          </ChunkyButton>
        </div>

        <div className="mt-4 space-y-1.5">
          <label
            htmlFor="settings-discord-webhook"
            className="block text-xs font-semibold text-slate-700"
          >
            Discord Webhook URL ({activeCourse.subject.trim() || '현재 과목'})
          </label>
          <input
            id="settings-discord-webhook"
            value={activeCourse.webhookUrl}
            onChange={(e) => onUpdateWebhookUrl(e.target.value)}
            placeholder="https://discord.com/api/webhooks/..."
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
          />
          <p className="text-[11px] text-slate-400">
            유효한 Discord Webhook 주소가 입력된 경우에만 서버를 통해 메신저 알림을 전송합니다.
          </p>
        </div>
      </section>

      {/* 계정 및 데이터 저장 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 max-md:p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900">계정 및 클라우드 동기화</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              저장 상태: <span className="font-semibold text-slate-800">{saveBadgeText}</span>
              {userEmail ? ` · ${userEmail}` : ' · 브라우저 로컬 저장소 사용 중'}
            </p>
          </div>
          {userEmail ? (
            <button
              type="button"
              onClick={onLogout}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              로그아웃
            </button>
          ) : (
            <ChunkyButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={onOpenAuth}
              className="max-md:w-full"
            >
              로그인 / 클라우드 동기화
            </ChunkyButton>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-xs font-bold text-slate-800">학습 데이터 JSON 백업</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              전체 과목, 단원, 오답노트, 공통 가용시간 설정, 승인된 통합 계획을 파일로 보관합니다.
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportBackup}
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 max-md:w-full"
          >
            JSON 백업 다운로드
          </button>
        </div>

        {exportNotice && (
          <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
            {exportNotice}
          </p>
        )}
      </section>

      {/* 개인정보 및 데이터 처리 원칙 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 max-md:p-4">
        <h2 className="text-sm font-bold text-slate-900">개인정보 및 강의자료 보호 안내</h2>
        <ul className="mt-3 space-y-2 text-xs leading-relaxed text-slate-600">
          <li>
            • 클라우드 저장 시 모든 과목(`courses`), 학습 설정(`study_settings`), 학습계획(
            `study_plans`)은 Supabase 행 수준 보안(RLS: `auth.uid() = user_id`)으로 본인 계정만
            조회·수정할 수 있습니다.
          </li>
          <li>
            • PDF 원본 파일은 브라우저 메모리에서만 열람되며, 새로고침 시 자동 해제됩니다.
          </li>
          <li>
            • 외부 AI 모델(Gemini / 추후 OpenAI) 호출 시에는 사용자가 질문하거나 분석을 요청한
            범위의 자료만 전송됩니다. 민감한 개인정보가 포함된 문서는 업로드를 피해 주세요.
          </li>
        </ul>

        <div className="mt-4 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={onResetCurrentCourse}
            className="rounded-lg border border-rose-200 bg-rose-50/50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
          >
            현재 과목({activeCourse.subject.trim() || '제목 없는 과목'}) 학습 데이터 초기화
          </button>
        </div>
      </section>
    </div>
  );
}

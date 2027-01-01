'use client';

import React from 'react';
import type { WorkspaceViewId } from '@/components/WorkspaceSidebar';
import ChunkyButton from '@/components/ui/ChunkyButton';

export interface OnboardingGuideViewProps {
  courseCount: number;
  unitCount: number;
  hasSavedSettings: boolean;
  activePlanVersion: number | null;
  completedMissionCount: number;
  isLoggedIn: boolean;
  userEmail?: string | null;
  onNavigate: (view: WorkspaceViewId) => void;
  onOpenAuth: () => void;
}

export default function OnboardingGuideView({
  courseCount,
  unitCount,
  hasSavedSettings,
  activePlanVersion,
  completedMissionCount,
  isLoggedIn,
  userEmail,
  onNavigate,
  onOpenAuth,
}: OnboardingGuideViewProps) {
  const checklist = [
    {
      step: '01',
      title: '전공 과목 및 시험일 등록',
      detail:
        courseCount > 0
          ? `현재 ${courseCount}개 과목이 등록되어 있습니다.`
          : '시험을 준비할 과목과 D-Day를 추가하세요.',
      done: courseCount > 0,
      actionLabel: '과목 관리로 이동',
      target: 'courses' as WorkspaceViewId,
    },
    {
      step: '02',
      title: '강의자료 업로드 및 단원 확정',
      detail:
        unitCount > 0
          ? `전 과목 합산 ${unitCount}개 단원이 구조화되어 있습니다.`
          : 'PDF 또는 강의노트 텍스트를 올려 단원과 핵심 개념을 확정하세요.',
      done: unitCount > 0,
      actionLabel: '강의자료 업로드',
      target: 'materials' as WorkspaceViewId,
    },
    {
      step: '03',
      title: '하루 공통 가용시간 및 개인 일정 설정',
      detail: hasSavedSettings
        ? '전체 과목 공통 일일 가용시간이 저장되었습니다.'
        : '모든 과목이 공유할 하루 학습 시간과 개인 일정을 분 단위로 설정하세요.',
      done: hasSavedSettings,
      actionLabel: '학습계획 설정',
      target: 'planner' as WorkspaceViewId,
    },
    {
      step: '04',
      title: '다중 과목 통합 학습계획 승인',
      detail:
        activePlanVersion !== null
          ? `통합 계획 v${activePlanVersion}이 승인되어 전체 과목에 적용 중입니다.`
          : '엔진이 계산한 30분 슬롯 배정 초안을 검토하고 승인하세요.',
      done: activePlanVersion !== null,
      actionLabel: '계획 초안 보기',
      target: 'planner' as WorkspaceViewId,
    },
    {
      step: '05',
      title: '오늘의 미션 수행 및 완료 기록',
      detail:
        completedMissionCount > 0
          ? `누적 ${completedMissionCount}건의 미션을 완료했습니다.`
          : '메인 대시보드에서 오늘의 미션을 체크해 학습 이력을 쌓으세요.',
      done: completedMissionCount > 0,
      actionLabel: '메인 대시보드',
      target: 'dashboard' as WorkspaceViewId,
    },
  ];

  const completedSteps = checklist.filter((item) => item.done).length;

  return (
    <div className="space-y-6">
      {/* 개요 배너 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 max-md:p-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl space-y-1.5">
            <p className="text-xs font-semibold tracking-wide text-[#1D4ED8]">
              STUDYLOOP WORKFLOW GUIDE
            </p>
            <h2 className="text-xl font-extrabold tracking-tight text-slate-900">
              목표 설정부터 동적 재계획까지, 한 화면에서 이어지는 전공 시험 관리
            </h2>
            <p className="text-sm leading-relaxed text-slate-600">
              StudyLoop는 과목 등록, 자료 열람, 다중 과목 시간 배정, 완료 이력 보존 재계획까지
              핵심 관리 기능을 토큰 비용 없이 결정론적으로 처리하고, AI는 개념 힌트와 문제 출제에만
              집중하도록 설계되었습니다.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-right">
            <p className="text-[11px] font-semibold text-slate-500">초기 준비 진행률</p>
            <p className="mt-0.5 text-2xl font-extrabold text-slate-900 tabular-nums">
              {completedSteps}
              <span className="text-sm font-semibold text-slate-400"> / {checklist.length}</span>
            </p>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-slate-600">
            <span
              className={`inline-flex items-center rounded-md px-2 py-0.5 font-semibold ${
                isLoggedIn
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-slate-100 text-slate-700'
              }`}
            >
              {isLoggedIn ? '클라우드 동기화 활성' : '게스트 로컬 모드'}
            </span>
            <span>
              {isLoggedIn
                ? `${userEmail ?? '로그인 계정'}에 과목·통합 학습계획이 자동 저장됩니다.`
                : '로그인하면 여러 기기에서 과목과 통합 학습계획을 안전하게 동기화할 수 있습니다.'}
            </span>
          </div>
          {!isLoggedIn && (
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
      </section>

      {/* 단계별 체크리스트 */}
      <section className="rounded-2xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-6 py-4 max-md:px-4">
          <h3 className="text-sm font-bold text-slate-900">시작 체크리스트</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            아래 순서대로 설정을 마치면 다중 과목 일정과 일일 미션이 자동으로 연동됩니다.
          </p>
        </div>

        <div className="divide-y divide-slate-100">
          {checklist.map((item) => (
            <div
              key={item.step}
              className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 max-md:px-4"
            >
              <div className="flex min-w-0 flex-1 items-start gap-3.5">
                <span
                  className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold tabular-nums ${
                    item.done
                      ? 'bg-[#EEF5FF] text-[#1D4ED8]'
                      : 'border border-slate-200 bg-slate-50 text-slate-500'
                  }`}
                >
                  {item.done ? '✓' : item.step}
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900">{item.title}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{item.detail}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate(item.target)}
                className="shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 max-md:w-full"
              >
                {item.actionLabel}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* 5단계 구조 요약 */}
      <section className="grid gap-3 md:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-[11px] font-semibold text-slate-400">STAGE 1</p>
          <h4 className="mt-1 text-sm font-bold text-slate-900">목표 · 자료 구조화</h4>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            전공 과목별 시험일, 출제 경향, PDF·강의노트를 정리하고 단원 중요도를 확정합니다.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-[11px] font-semibold text-slate-400">STAGE 2–4</p>
          <h4 className="mt-1 text-sm font-bold text-slate-900">슬롯 배정 · 학습 · 점검</h4>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            개인 일정과 시험 당일 차감을 반영해 30분 단위로 배정하고 튜터·퀴즈·숙달도를 점검합니다.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-[11px] font-semibold text-slate-400">STAGE 5</p>
          <h4 className="mt-1 text-sm font-bold text-slate-900">완료 보존 동적 재계획</h4>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            미완료 분량과 취약 단원을 우선 재배치하며, 기존 완료 미션 기록은 버전 단위로 보존합니다.
          </p>
        </div>
      </section>
    </div>
  );
}

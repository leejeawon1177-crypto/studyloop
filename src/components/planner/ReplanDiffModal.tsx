'use client';

import React, { useEffect, useMemo, useState } from 'react';
import type { PlannedMission } from '@/lib/planner';
import { buildPlanDiff } from '@/lib/planner';
import MathText from '@/components/MathText';
import ChunkyButton from '@/components/ui/ChunkyButton';
import StudyCard from '@/components/ui/StudyCard';
import {
  buildCourseNameMap,
  buildUnitTitleMap,
  formatLocalDate,
  formatMinutes,
  formatSeoulTimestamp,
  formatSignedMinutes,
  makeUnitCompositeKey,
  MISSION_KIND_META,
  resolveCourseUnitLabel,
  type PlanDiffResult,
  type PlannerCourseMeta,
  type PlannerUnitMeta,
} from './plannerUiTypes';

export interface ReplanDiffModalProps {
  /** 재계획 이전 활성 계획의 미션 목록 */
  beforeMissions: readonly PlannedMission[];
  /** 재계획 초안의 미션 목록 */
  afterMissions: readonly PlannedMission[];
  /** 이미 계산된 buildPlanDiff() 결과 (생략 시 내부에서 자동 계산) */
  diff?: PlanDiffResult;
  baseVersion?: number | null;
  nextVersion?: number | null;
  /** Gemini가 생성한 재계획 사유 설명 (선택, MathText 지원) */
  replanReason?: string;
  courses?: readonly PlannerCourseMeta[];
  units?: readonly PlannerUnitMeta[];
  /** 'modal': 하단 탭바(z-40) 위 z-50 오버레이 / 'card': 인라인 카드 */
  mode?: 'modal' | 'card';
  /** mode='modal'일 때 표시 여부 */
  open?: boolean;
  onClose?: () => void;
  onApprove?: () => void;
  onReject?: () => void;
  isSubmitting?: boolean;
}

type DiffSectionTab = 'summary' | 'missions';

export default function ReplanDiffModal({
  beforeMissions,
  afterMissions,
  diff,
  baseVersion,
  nextVersion,
  replanReason,
  courses,
  units,
  mode = 'modal',
  open = true,
  onClose,
  onApprove,
  onReject,
  isSubmitting = false,
}: ReplanDiffModalProps) {
  const [activeTab, setActiveTab] = useState<DiffSectionTab>('summary');
  const [showPreservedDetails, setShowPreservedDetails] = useState(false);

  const isVisible = mode === 'card' || open;

  useEffect(() => {
    if (mode !== 'modal' || !open || !onClose) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mode, open, onClose]);

  const courseMap = useMemo(() => buildCourseNameMap(courses), [courses]);
  const unitMap = useMemo(() => buildUnitTitleMap(units), [units]);

  const computedDiffState = useMemo<{
    result: PlanDiffResult | null;
    error: string | null;
  }>(() => {
    if (diff) return { result: diff, error: null };
    try {
      return { result: buildPlanDiff(beforeMissions, afterMissions), error: null };
    } catch (e) {
      return {
        result: null,
        error: e instanceof Error ? e.message : '재계획 변경 비교를 계산할 수 없습니다.',
      };
    }
  }, [diff, beforeMissions, afterMissions]);

  const beforeCompletedMissions = useMemo(
    () => beforeMissions.filter((m) => m.status === 'COMPLETED'),
    [beforeMissions]
  );

  const preservedCompletedMissions = useMemo(() => {
    const afterCompletedIds = new Set(
      afterMissions.filter((m) => m.status === 'COMPLETED').map((m) => m.id)
    );
    return beforeCompletedMissions.filter((m) => afterCompletedIds.has(m.id));
  }, [beforeCompletedMissions, afterMissions]);

  if (!isVisible) return null;

  const resolvedDiff = computedDiffState.result;
  const allCompletedPreserved =
    resolvedDiff !== null &&
    resolvedDiff.preservedCompletedCount === beforeCompletedMissions.length;

  const content = (
    <div className="space-y-4">
      {/* 상단 헤더 */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-xl border-2 border-[#BEE8FF] bg-[#F0FAFF] px-2.5 py-0.5 text-[11px] font-extrabold text-[#1899D6]">
              재계획 변경 비교 (Diff)
            </span>
            {typeof baseVersion === 'number' && (
              <span className="rounded-xl border-2 border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-bold text-slate-600 tabular-nums">
                v{baseVersion} → v{nextVersion ?? baseVersion + 1}
              </span>
            )}
          </div>
          <h2 className="text-base font-extrabold text-slate-900">
            재계획 전·후 비교 및 완료 미션 보존 확인
          </h2>
        </div>

        {mode === 'modal' && onClose && (
          <ChunkyButton
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClose}
            aria-label="비교 모달 닫기"
            className="px-2.5 py-1.5 text-slate-500 max-md:min-h-11"
          >
            ✕ 닫기
          </ChunkyButton>
        )}
      </div>

      {/* 계산 오류 배너 */}
      {computedDiffState.error && (
        <div className="rounded-2xl border-2 border-[#FFB2B2] bg-[#FFDFE0] p-3.5 text-xs font-bold text-[#EA2B2B]">
          ⚠️ {computedDiffState.error}
        </div>
      )}

      {/* AI 재계획 사유 (선택) */}
      {replanReason && (
        <div className="rounded-2xl border-2 border-[#BEE8FF] bg-[#F0FAFF] p-3.5 text-xs text-slate-700">
          <p className="mb-1 text-[11px] font-extrabold text-[#1899D6]">재계획 사유</p>
          <MathText content={replanReason} className="text-xs text-slate-700" />
        </div>
      )}

      {resolvedDiff && (
        <>
          {/* 완료 미션 보존 현황 핵심 배너 */}
          <div
            className={`space-y-2.5 rounded-2xl border-2 p-4 ${
              allCompletedPreserved
                ? 'border-[#A5E870] bg-[#D7FFB8]'
                : 'border-[#FFB2B2] bg-[#FFDFE0]'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <span
                  className={`flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-extrabold text-white ${
                    allCompletedPreserved ? 'bg-[#58CC02]' : 'bg-[#FF4B4B]'
                  }`}
                >
                  {allCompletedPreserved ? '✓' : '!'}
                </span>
                <div>
                  <p
                    className={`text-sm font-extrabold ${
                      allCompletedPreserved ? 'text-[#3B8702]' : 'text-[#EA2B2B]'
                    }`}
                  >
                    {allCompletedPreserved
                      ? '완료 미션 이력이 100% 안전하게 보존됩니다'
                      : '완료 미션 이력 불일치가 감지되었습니다 — 계획을 다시 계산하세요'}
                  </p>
                  <p
                    className={`mt-0.5 text-xs font-semibold tabular-nums ${
                      allCompletedPreserved ? 'text-[#3B8702]/90' : 'text-[#C81E1E]'
                    }`}
                  >
                    보존된 완료 미션 {resolvedDiff.preservedCompletedCount}건 / 총{' '}
                    {formatMinutes(resolvedDiff.preservedCompletedMinutes)} (기존 완료{' '}
                    {beforeCompletedMissions.length}건)
                  </p>
                </div>
              </div>

              {preservedCompletedMissions.length > 0 && (
                <ChunkyButton
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowPreservedDetails((prev) => !prev)}
                  className="bg-white/90 max-md:w-full max-md:min-h-11"
                >
                  {showPreservedDetails
                    ? '보존 이력 접기'
                    : `보존된 완료 미션 ${preservedCompletedMissions.length}건 보기`}
                </ChunkyButton>
              )}
            </div>

            {showPreservedDetails && preservedCompletedMissions.length > 0 && (
              <div className="space-y-1.5 border-t border-[#58CC02]/25 pt-2.5">
                {preservedCompletedMissions.map((m) => {
                  const { courseName } = resolveCourseUnitLabel(
                    m.courseId,
                    m.unitId,
                    courseMap,
                    unitMap
                  );
                  return (
                    <div
                      key={m.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/90 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="mr-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-extrabold text-slate-700">
                          {courseName}
                        </span>
                        <span className="font-bold text-slate-900">{m.mission}</span>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          예정일 {formatLocalDate(m.scheduledDate)} · 완료{' '}
                          {formatSeoulTimestamp(m.completedAt)}
                        </p>
                      </div>
                      <span className="shrink-0 font-extrabold text-[#3B8702] tabular-nums">
                        {formatMinutes(m.estimatedMinutes)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 탭 전환 */}
          <div className="flex items-center gap-2 border-b-2 border-slate-100 pb-3">
            <ChunkyButton
              type="button"
              variant={activeTab === 'summary' ? 'secondary' : 'outline'}
              size="sm"
              onClick={() => setActiveTab('summary')}
              className="max-md:flex-1 max-md:min-h-11"
            >
              일자·단원별 증감 ({resolvedDiff.dayChanges.length + resolvedDiff.unitChanges.length})
            </ChunkyButton>
            <ChunkyButton
              type="button"
              variant={activeTab === 'missions' ? 'secondary' : 'outline'}
              size="sm"
              onClick={() => setActiveTab('missions')}
              className="max-md:flex-1 max-md:min-h-11"
            >
              예정 미션 전·후 목록 ({resolvedDiff.beforePending.length} →{' '}
              {resolvedDiff.afterPending.length})
            </ChunkyButton>
          </div>

          {/* 탭 1: 일자별 증감 + 단원별 증감 */}
          {activeTab === 'summary' && (
            <div className="space-y-4">
              {/* 일자별 변화 */}
              <div className="space-y-2">
                <h3 className="text-xs font-extrabold text-slate-800">
                  일자별 예정 학습시간 증감
                </h3>
                {resolvedDiff.dayChanges.length === 0 ? (
                  <p className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-500">
                    일자별 예정 학습시간 변동이 없습니다.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {resolvedDiff.dayChanges.map((change) => {
                      const isIncrease = change.deltaMinutes > 0;
                      return (
                        <div
                          key={change.date}
                          className={`flex items-center gap-2 rounded-xl border-2 px-3 py-1.5 text-xs font-bold tabular-nums ${
                            isIncrease
                              ? 'border-[#BEE8FF] bg-[#F0FAFF] text-[#1899D6]'
                              : 'border-[#FFD8A8] bg-[#FFF4E6] text-[#D97706]'
                          }`}
                        >
                          <span className="text-slate-700">{formatLocalDate(change.date)}</span>
                          <span className="font-extrabold">
                            {formatSignedMinutes(change.deltaMinutes)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 단원별 변화 */}
              <div className="space-y-2">
                <h3 className="text-xs font-extrabold text-slate-800">
                  단원별 예정 배정시간 변화
                </h3>
                {resolvedDiff.unitChanges.length === 0 ? (
                  <p className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-500">
                    단원별 총 예정 시간 변동이 없습니다. (날짜 재배치만 발생한 경우 예정 미션
                    탭에서 확인하세요.)
                  </p>
                ) : (
                  <div className="space-y-2">
                    {resolvedDiff.unitChanges.map((change) => {
                      const { courseName, unitTitle } = resolveCourseUnitLabel(
                        change.courseId,
                        change.unitId,
                        courseMap,
                        unitMap
                      );
                      const isIncrease = change.deltaMinutes > 0;

                      return (
                        <div
                          key={makeUnitCompositeKey(change.courseId, change.unitId)}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-slate-200 bg-white p-3 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <span className="mr-1.5 rounded-lg bg-slate-100 px-2 py-0.5 text-[10px] font-extrabold text-slate-700">
                              {courseName}
                            </span>
                            <MathText
                              content={unitTitle}
                              className="inline font-extrabold text-slate-900 [&_p]:mb-0 [&_p]:inline"
                            />
                          </div>

                          <div className="flex items-center gap-2 font-bold tabular-nums">
                            <span className="text-slate-400 line-through">
                              {formatMinutes(change.beforeMinutes)}
                            </span>
                            <span className="text-slate-400">→</span>
                            <span className="text-slate-900">
                              {formatMinutes(change.afterMinutes)}
                            </span>
                            <span
                              className={`rounded-lg px-2 py-0.5 text-[11px] font-extrabold ${
                                isIncrease
                                  ? 'bg-[#D7FFB8] text-[#3B8702]'
                                  : 'bg-[#FFDFE0] text-[#EA2B2B]'
                              }`}
                            >
                              {formatSignedMinutes(change.deltaMinutes)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 탭 2: 미완료 미션 전/후 비교 */}
          {activeTab === 'missions' && (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {/* 변경 전 */}
              <div className="space-y-2 rounded-2xl border-2 border-slate-200 bg-slate-50 p-3.5">
                <h3 className="text-xs font-extrabold text-slate-600">
                  변경 전 예정 미션 ({resolvedDiff.beforePending.length}건)
                </h3>
                {resolvedDiff.beforePending.length === 0 ? (
                  <p className="text-xs text-slate-400">기존 예정 미션이 없습니다.</p>
                ) : (
                  <div className="space-y-1.5">
                    {resolvedDiff.beforePending.map((m) => {
                      const { courseName } = resolveCourseUnitLabel(
                        m.courseId,
                        m.unitId,
                        courseMap,
                        unitMap
                      );
                      return (
                        <div
                          key={m.id}
                          className="rounded-xl border border-slate-200 bg-white p-2.5 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <span className="font-bold text-slate-500">
                              {formatLocalDate(m.scheduledDate)} · {courseName}
                            </span>
                            <span className="font-extrabold text-slate-600 tabular-nums">
                              {formatMinutes(m.estimatedMinutes)}
                            </span>
                          </div>
                          <MathText
                            content={m.mission}
                            className="mt-1 text-slate-700 [&_p]:mb-0"
                          />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 변경 후 */}
              <div className="space-y-2 rounded-2xl border-2 border-[#BEE8FF] bg-[#F0FAFF] p-3.5">
                <h3 className="text-xs font-extrabold text-[#1899D6]">
                  변경 후 예정 미션 ({resolvedDiff.afterPending.length}건)
                </h3>
                {resolvedDiff.afterPending.length === 0 ? (
                  <p className="text-xs text-slate-400">새로 배정된 예정 미션이 없습니다.</p>
                ) : (
                  <div className="space-y-1.5">
                    {resolvedDiff.afterPending.map((m) => {
                      const kindMeta = MISSION_KIND_META[m.kind];
                      const { courseName } = resolveCourseUnitLabel(
                        m.courseId,
                        m.unitId,
                        courseMap,
                        unitMap
                      );
                      return (
                        <div
                          key={m.id}
                          className="rounded-xl border border-[#BEE8FF] bg-white p-2.5 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <div className="flex flex-wrap items-center gap-1">
                              <span className="font-bold text-[#1899D6]">
                                {formatLocalDate(m.scheduledDate)}
                              </span>
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                                {courseName}
                              </span>
                              <span
                                className={`rounded border px-1.5 py-0.5 text-[10px] font-extrabold ${kindMeta.badgeClass}`}
                              >
                                {kindMeta.label}
                              </span>
                            </div>
                            <span className="font-extrabold text-slate-900 tabular-nums">
                              {formatMinutes(m.estimatedMinutes)}
                            </span>
                          </div>
                          <MathText
                            content={m.mission}
                            className="mt-1 font-semibold text-slate-900 [&_p]:mb-0"
                          />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* 하단 액션 버튼 */}
      {(onApprove || onReject || (mode === 'modal' && onClose)) && (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t-2 border-slate-100 pt-3.5 max-md:flex-col-reverse max-md:items-stretch">
          {onReject && (
            <ChunkyButton
              type="button"
              variant="outline"
              size="md"
              disabled={isSubmitting}
              onClick={onReject}
              className="max-md:min-h-11"
            >
              변경 취소
            </ChunkyButton>
          )}
          {!onReject && mode === 'modal' && onClose && (
            <ChunkyButton
              type="button"
              variant="outline"
              size="md"
              onClick={onClose}
              className="max-md:min-h-11"
            >
              닫기
            </ChunkyButton>
          )}
          {onApprove && (
            <ChunkyButton
              type="button"
              variant="primary"
              size="md"
              disabled={isSubmitting || !allCompletedPreserved}
              onClick={onApprove}
              className="max-md:min-h-11"
            >
              {isSubmitting ? '반영 중...' : '재계획 승인 및 반영'}
            </ChunkyButton>
          )}
        </div>
      )}
    </div>
  );

  if (mode === 'card') {
    return <StudyCard className="max-md:p-4">{content}</StudyCard>;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="재계획 전후 비교"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && onClose) onClose();
      }}
    >
      <div
        className="max-h-[92dvh] w-full max-w-4xl overflow-y-auto rounded-t-3xl border-2 border-slate-200 bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl sm:p-6"
      >
        {content}
      </div>
    </div>
  );
}

'use client';

import React, { useMemo, useState } from 'react';
import type { LocalDate, PlanDraft, PlannedMission, ScheduledDay } from '@/lib/planner';
import MathText from '@/components/MathText';
import ChunkyButton from '@/components/ui/ChunkyButton';
import StudyCard from '@/components/ui/StudyCard';
import StudyProgressBar from '@/components/ui/StudyProgressBar';
import {
  buildCourseNameMap,
  buildUnitTitleMap,
  formatLocalDate,
  formatMinutes,
  makeUnitCompositeKey,
  MISSION_KIND_META,
  MISSION_STATUS_META,
  resolveCourseUnitLabel,
  SLOT_MINUTES,
  STRATEGY_LABELS,
  type PlanAlternative,
  type PlannerCourseMeta,
  type PlannerStrategy,
  type PlannerUnitMeta,
} from './plannerUiTypes';

export interface PlanDraftReviewCardProps {
  /** optimizeStudyPlan()이 반환한 통합 학습계획 초안 */
  draft: PlanDraft;
  /** 과목명 표시용 메타데이터 */
  courses?: readonly PlannerCourseMeta[];
  /** 단원명 표시용 메타데이터 */
  units?: readonly PlannerUnitMeta[];
  /** Gemini가 생성한 계획 수립/재계획 사유 설명 (선택, MathText 지원) */
  aiExplanation?: string;
  /** 초안 계산에 사용된 전략 (표시용) */
  strategy?: PlannerStrategy;
  /** 초안 승인 핸들러 */
  onApprove: (draft: PlanDraft) => void;
  /** 초안 거절/취소 핸들러 */
  onReject: (draft: PlanDraft) => void;
  /** 시간 부족 대안 선택 핸들러 (선택) */
  onSelectAlternative?: (alternative: PlanAlternative) => void;
  /** 재계획 전/후 비교 모달 열기 핸들러 (선택) */
  onOpenDiff?: () => void;
  isSubmitting?: boolean;
  approveLabel?: string;
  rejectLabel?: string;
}

type PreviewTab = 'schedule' | 'units';

export default function PlanDraftReviewCard({
  draft,
  courses,
  units,
  aiExplanation,
  strategy = 'BALANCED',
  onApprove,
  onReject,
  onSelectAlternative,
  onOpenDiff,
  isSubmitting = false,
  approveLabel = '학습계획 승인 및 반영',
  rejectLabel = '초안 거절',
}: PlanDraftReviewCardProps) {
  const [activeTab, setActiveTab] = useState<PreviewTab>('schedule');

  const courseMap = useMemo(() => buildCourseNameMap(courses), [courses]);
  const unitMap = useMemo(() => buildUnitTitleMap(units), [units]);

  const highPriorityAlt = useMemo(
    () =>
      draft.alternatives.find(
        (alt): alt is Extract<PlanAlternative, { kind: 'HIGH_PRIORITY_FOCUS' }> =>
          alt.kind === 'HIGH_PRIORITY_FOCUS'
      ),
    [draft.alternatives]
  );

  const increaseBudgetAlts = useMemo(
    () =>
      draft.alternatives.filter(
        (alt): alt is Extract<PlanAlternative, { kind: 'INCREASE_BUDGET' }> =>
          alt.kind === 'INCREASE_BUDGET'
      ),
    [draft.alternatives]
  );

  const trimScopeAlt = useMemo(
    () =>
      draft.alternatives.find(
        (alt): alt is Extract<PlanAlternative, { kind: 'TRIM_SCOPE' }> =>
          alt.kind === 'TRIM_SCOPE'
      ),
    [draft.alternatives]
  );

  const scheduledDayMap = useMemo(() => {
    const map = new Map<LocalDate, ScheduledDay>();
    for (const day of draft.days) {
      map.set(day.date, day);
    }
    return map;
  }, [draft.days]);

  const groupedByDate = useMemo(() => {
    const groups = new Map<LocalDate, PlannedMission[]>();
    for (const day of draft.days) {
      groups.set(day.date, []);
    }
    for (const mission of draft.missions) {
      const list = groups.get(mission.scheduledDate) ?? [];
      list.push(mission);
      groups.set(mission.scheduledDate, list);
    }
    return [...groups.entries()]
      .filter(([, list]) => list.length > 0)
      .sort(([a], [b]) => a.localeCompare(b));
  }, [draft.days, draft.missions]);

  const sortedUnitAllocations = useMemo(
    () => [...draft.units].sort((a, b) => b.priority - a.priority),
    [draft.units]
  );

  const completedMissionCount = useMemo(
    () => draft.missions.filter((m) => m.status === 'COMPLETED').length,
    [draft.missions]
  );

  const pendingMissionCount = useMemo(
    () => draft.missions.filter((m) => m.status === 'PENDING').length,
    [draft.missions]
  );

  const hasDeficit = draft.deficitMinutes > 0;
  const allocatedSlots = Math.round(draft.allocatedMinutes / SLOT_MINUTES);
  const requiredSlots = Math.round(draft.requiredMinutes / SLOT_MINUTES);

  return (
    <StudyCard className="space-y-5 max-md:p-4">
      {/* 헤더 */}
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-xl border-2 border-[#BEE8FF] bg-[#F0FAFF] px-2.5 py-0.5 text-[11px] font-extrabold text-[#1899D6]">
              {draft.baseVersion === null
                ? '신규 통합 초안'
                : `v${draft.baseVersion} → v${draft.baseVersion + 1} 재계획 초안`}
            </span>
            <span className="rounded-xl border-2 border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-bold text-slate-600">
              {STRATEGY_LABELS[strategy]}
            </span>
            <span className="text-[11px] font-semibold text-slate-500">
              기준일 {formatLocalDate(draft.startDate)}
            </span>
          </div>
          <h2 className="text-base font-extrabold text-slate-900">
            다중 과목 통합 학습계획 초안 검토
          </h2>
          <p className="text-xs text-slate-500">
            예정 미션 {pendingMissionCount}건 · 완료 보존 {completedMissionCount}건 — 내용을 확인한
            뒤 승인하면 전체 과목 일정에 반영됩니다.
          </p>
        </div>

        {onOpenDiff && draft.baseVersion !== null && (
          <ChunkyButton
            type="button"
            variant="outline"
            size="sm"
            onClick={onOpenDiff}
            disabled={isSubmitting}
            className="max-md:w-full max-md:min-h-11"
          >
            전·후 비교(Diff) 보기
          </ChunkyButton>
        )}
      </div>

      {/* 배정 충족률 바 + 요약 지표 */}
      <div className="space-y-3">
        <StudyProgressBar
          current={allocatedSlots}
          total={requiredSlots}
          label="30분 슬롯 배정"
        />

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div className="rounded-2xl border-2 border-slate-200 bg-slate-50 p-3">
            <p className="text-[11px] font-bold text-slate-500">남은 필요 학습량</p>
            <p className="mt-0.5 text-lg font-extrabold text-slate-900 tabular-nums">
              {formatMinutes(draft.requiredMinutes)}
            </p>
          </div>
          <div className="rounded-2xl border-2 border-[#A5E870] bg-[#F3FFE8] p-3">
            <p className="text-[11px] font-bold text-[#3B8702]">배정 완료</p>
            <p className="mt-0.5 text-lg font-extrabold text-[#46A302] tabular-nums">
              {formatMinutes(draft.allocatedMinutes)}
            </p>
          </div>
          <div
            className={`rounded-2xl border-2 p-3 ${
              hasDeficit
                ? 'border-[#FFB2B2] bg-[#FFDFE0]'
                : 'border-slate-200 bg-slate-50'
            }`}
          >
            <p
              className={`text-[11px] font-bold ${
                hasDeficit ? 'text-[#C81E1E]' : 'text-slate-500'
              }`}
            >
              부족 시간
            </p>
            <p
              className={`mt-0.5 text-lg font-extrabold tabular-nums ${
                hasDeficit ? 'text-[#EA2B2B]' : 'text-slate-700'
              }`}
            >
              {formatMinutes(draft.deficitMinutes)}
            </p>
          </div>
        </div>
      </div>

      {/* AI 설명 (선택) */}
      {aiExplanation && (
        <div className="rounded-2xl border-2 border-[#BEE8FF] bg-[#F0FAFF] p-3.5 text-xs text-slate-700">
          <p className="mb-1 text-[11px] font-extrabold text-[#1899D6]">AI 계획 수립 요약</p>
          <MathText content={aiExplanation} className="text-xs text-slate-700" />
        </div>
      )}

      {/* 시간 부족 시 대안 3종 카드 */}
      {hasDeficit && (
        <div className="space-y-3 rounded-2xl border-2 border-[#FFD8A8] bg-[#FFF9F0] p-4 max-md:p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-[#D97706]">
                ⚠️ 가용 시간이 {formatMinutes(draft.deficitMinutes)} 부족합니다 — 대안 3종
              </h3>
              <p className="mt-0.5 text-xs text-amber-800/80">
                현재 예산 그대로 승인하거나, 아래 3가지 전략 중 하나를 선택해 다시 계산할 수
                있습니다.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            {/* 대안 1: 핵심 단원 집중 */}
            <div className="flex flex-col justify-between rounded-2xl border-2 border-slate-200 border-b-4 bg-white p-3.5">
              <div className="space-y-2">
                <div className="flex items-center gap-1.5">
                  <span className="rounded-lg bg-[#FFF4E6] px-2 py-0.5 text-[11px] font-extrabold text-[#FF9600]">
                    대안 1
                  </span>
                  <h4 className="text-xs font-extrabold text-slate-900">핵심 단원 집중</h4>
                </div>
                <p className="text-[11px] leading-relaxed text-slate-600">
                  우선순위 가중치를 높여 상위 핵심 단원에 슬롯을 우선 집중 배정합니다.
                </p>
                {highPriorityAlt && highPriorityAlt.units.length > 0 && (
                  <ul className="space-y-1">
                    {highPriorityAlt.units.map((u) => {
                      const { courseName, unitTitle } = resolveCourseUnitLabel(
                        u.courseId,
                        u.unitId,
                        courseMap,
                        unitMap
                      );
                      return (
                        <li
                          key={makeUnitCompositeKey(u.courseId, u.unitId)}
                          className="rounded-lg bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700"
                        >
                          <span className="text-[#1899D6]">[{courseName}]</span> {unitTitle}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
              {onSelectAlternative && highPriorityAlt && (
                <ChunkyButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  fullWidth
                  disabled={isSubmitting}
                  onClick={() => onSelectAlternative(highPriorityAlt)}
                  className="mt-3 max-md:min-h-11"
                >
                  핵심 집중으로 재계산
                </ChunkyButton>
              )}
            </div>

            {/* 대안 2: 가용 시간 증액 */}
            <div className="flex flex-col justify-between rounded-2xl border-2 border-slate-200 border-b-4 bg-white p-3.5">
              <div className="space-y-2">
                <div className="flex items-center gap-1.5">
                  <span className="rounded-lg bg-[#F0FAFF] px-2 py-0.5 text-[11px] font-extrabold text-[#1899D6]">
                    대안 2
                  </span>
                  <h4 className="text-xs font-extrabold text-slate-900">일일 가용시간 증액</h4>
                </div>
                {increaseBudgetAlts.length > 0 ? (
                  <div className="space-y-2">
                    <p className="text-[11px] leading-relaxed text-slate-600">
                      아래 날짜에 학습 시간을 늘리면 부족한 슬롯을 기한 내에 채울 수 있습니다.
                    </p>
                    <div className="space-y-1.5">
                      {increaseBudgetAlts.map((alt, idx) => (
                        <div
                          key={`${alt.extraMinutesPerDay}-${idx}`}
                          className="rounded-xl border border-[#BEE8FF] bg-[#F0FAFF] p-2 text-[11px]"
                        >
                          <p className="font-extrabold text-[#1899D6]">
                            하루 +{formatMinutes(alt.extraMinutesPerDay)} 증액 ({alt.dates.length}
                            일)
                          </p>
                          <p className="mt-0.5 text-slate-600">
                            {alt.dates.slice(0, 4).join(', ')}
                            {alt.dates.length > 4 ? ` 외 ${alt.dates.length - 4}일` : ''}
                          </p>
                          {onSelectAlternative && (
                            <ChunkyButton
                              type="button"
                              variant="outline"
                              size="sm"
                              fullWidth
                              disabled={isSubmitting}
                              onClick={() => onSelectAlternative(alt)}
                              className="mt-2 max-md:min-h-11"
                            >
                              이 날짜에 +{formatMinutes(alt.extraMinutesPerDay)} 적용
                            </ChunkyButton>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] leading-relaxed text-slate-500">
                    시험일 이전의 하루 상한(24시간) 또는 단원별 일일 상한에 도달해 추가 증액 가능한
                    날짜가 없습니다.
                  </p>
                )}
              </div>
            </div>

            {/* 대안 3: 학습 범위 축소 */}
            <div className="flex flex-col justify-between rounded-2xl border-2 border-slate-200 border-b-4 bg-white p-3.5">
              <div className="space-y-2">
                <div className="flex items-center gap-1.5">
                  <span className="rounded-lg bg-[#FFF0F0] px-2 py-0.5 text-[11px] font-extrabold text-[#EA2B2B]">
                    대안 3
                  </span>
                  <h4 className="text-xs font-extrabold text-slate-900">하위 단원 범위 축소</h4>
                </div>
                <p className="text-[11px] leading-relaxed text-slate-600">
                  우선순위가 낮은 단원을 범위에서 제외하거나 예상 시간을 줄여 핵심 완성도를
                  높입니다.
                </p>
                {trimScopeAlt && trimScopeAlt.units.length > 0 && (
                  <ul className="space-y-1">
                    {trimScopeAlt.units.map((u) => {
                      const { courseName, unitTitle } = resolveCourseUnitLabel(
                        u.courseId,
                        u.unitId,
                        courseMap,
                        unitMap
                      );
                      return (
                        <li
                          key={makeUnitCompositeKey(u.courseId, u.unitId)}
                          className="rounded-lg bg-rose-50/70 px-2 py-1 text-[11px] font-semibold text-rose-800"
                        >
                          <span className="font-extrabold">[{courseName}]</span> {unitTitle}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
              {onSelectAlternative && trimScopeAlt && (
                <ChunkyButton
                  type="button"
                  variant="outline"
                  size="sm"
                  fullWidth
                  disabled={isSubmitting}
                  onClick={() => onSelectAlternative(trimScopeAlt)}
                  className="mt-3 max-md:min-h-11"
                >
                  범위 축소 제안 적용
                </ChunkyButton>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 미리보기 탭 전환 */}
      <div className="flex items-center gap-2 border-b-2 border-slate-100 pb-3">
        <ChunkyButton
          type="button"
          variant={activeTab === 'schedule' ? 'secondary' : 'outline'}
          size="sm"
          onClick={() => setActiveTab('schedule')}
          className="max-md:flex-1 max-md:min-h-11"
        >
          일자별 시간표 ({groupedByDate.length}일)
        </ChunkyButton>
        <ChunkyButton
          type="button"
          variant={activeTab === 'units' ? 'secondary' : 'outline'}
          size="sm"
          onClick={() => setActiveTab('units')}
          className="max-md:flex-1 max-md:min-h-11"
        >
          단원별 배정 ({sortedUnitAllocations.length}개)
        </ChunkyButton>
      </div>

      {/* 탭 1: 일자별 시간표 */}
      {activeTab === 'schedule' && (
        <div className="space-y-3">
          {groupedByDate.length === 0 ? (
            <p className="rounded-2xl border-2 border-dashed border-slate-200 px-4 py-6 text-center text-xs text-slate-400">
              배정된 미션이 없습니다. 일일 가용시간이나 시험 일자를 확인해 주세요.
            </p>
          ) : (
            groupedByDate.map(([date, missions]) => {
              const dayInfo = scheduledDayMap.get(date);
              const totalDayMinutes = missions.reduce((sum, m) => sum + m.estimatedMinutes, 0);

              return (
                <div
                  key={date}
                  className="space-y-2 rounded-2xl border-2 border-slate-200 bg-slate-50/70 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-xl bg-white px-2.5 py-1 text-xs font-extrabold text-slate-900 shadow-xs">
                        {formatLocalDate(date)}
                      </span>
                      <span className="text-xs font-bold text-[#46A302] tabular-nums">
                        총 {formatMinutes(totalDayMinutes)}
                      </span>
                    </div>

                    {dayInfo && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-slate-500 tabular-nums">
                        <span>슬롯 {formatMinutes(dayInfo.slotMinutes)}</span>
                        {dayInfo.personalMinutes > 0 && (
                          <span>· 개인 -{formatMinutes(dayInfo.personalMinutes)}</span>
                        )}
                        {dayInfo.examMinutes > 0 && (
                          <span className="text-[#FF9600]">
                            · 시험 -{formatMinutes(dayInfo.examMinutes)}
                          </span>
                        )}
                        {dayInfo.completedMinutes > 0 && (
                          <span className="text-[#3B8702]">
                            · 완료 {formatMinutes(dayInfo.completedMinutes)}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    {missions.map((mission) => {
                      const kindMeta = MISSION_KIND_META[mission.kind];
                      const statusMeta = MISSION_STATUS_META[mission.status];
                      const { courseName } = resolveCourseUnitLabel(
                        mission.courseId,
                        mission.unitId,
                        courseMap,
                        unitMap
                      );

                      return (
                        <div
                          key={mission.id}
                          className={`flex flex-wrap items-start justify-between gap-2 rounded-xl border-2 p-3 ${
                            mission.status === 'COMPLETED'
                              ? 'border-[#A5E870] bg-[#F3FFE8]'
                              : 'border-slate-200 bg-white'
                          }`}
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[10px] font-extrabold text-slate-700">
                                {courseName}
                              </span>
                              <span
                                className={`rounded-lg border px-2 py-0.5 text-[10px] font-extrabold ${kindMeta.badgeClass}`}
                              >
                                {kindMeta.label}
                              </span>
                              <span
                                className={`rounded-lg border px-2 py-0.5 text-[10px] font-bold ${statusMeta.badgeClass}`}
                              >
                                {statusMeta.label}
                              </span>
                            </div>
                            <MathText
                              content={mission.mission}
                              className="text-xs font-bold text-slate-900 [&_p]:mb-0"
                            />
                          </div>

                          <span className="shrink-0 rounded-xl bg-slate-100 px-2.5 py-1 text-xs font-extrabold text-slate-700 tabular-nums">
                            {formatMinutes(mission.estimatedMinutes)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* 탭 2: 단원별 배정 현황 */}
      {activeTab === 'units' && (
        <div className="space-y-2">
          {sortedUnitAllocations.map((allocation) => {
            const key = makeUnitCompositeKey(allocation.courseId, allocation.unitId);
            const { courseName, unitTitle } = resolveCourseUnitLabel(
              allocation.courseId,
              allocation.unitId,
              courseMap,
              unitMap
            );
            const ratio =
              allocation.requiredMinutes > 0
                ? Math.min(
                    100,
                    Math.round((allocation.allocatedMinutes / allocation.requiredMinutes) * 100)
                  )
                : 100;
            const unitHasDeficit = allocation.deficitMinutes > 0;

            return (
              <div
                key={key}
                className="space-y-2 rounded-2xl border-2 border-slate-200 bg-white p-3.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-lg bg-[#F0FAFF] px-2 py-0.5 text-[10px] font-extrabold text-[#1899D6]">
                        {courseName}
                      </span>
                      <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600 tabular-nums">
                        우선순위 {allocation.priority.toFixed(2)}
                      </span>
                      {unitHasDeficit && (
                        <span className="rounded-lg bg-[#FFDFE0] px-2 py-0.5 text-[10px] font-extrabold text-[#EA2B2B]">
                          부족 {formatMinutes(allocation.deficitMinutes)}
                        </span>
                      )}
                    </div>
                    <MathText
                      content={unitTitle}
                      className="mt-1 text-xs font-extrabold text-slate-900 [&_p]:mb-0"
                    />
                  </div>
                  <span className="shrink-0 text-xs font-bold text-slate-600 tabular-nums">
                    {formatMinutes(allocation.allocatedMinutes)} /{' '}
                    {formatMinutes(allocation.requiredMinutes)}
                  </span>
                </div>

                <div className="relative h-3 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className={`relative h-full rounded-full transition-all duration-300 ${
                      unitHasDeficit ? 'bg-[#FF9600]' : 'bg-[#58CC02]'
                    }`}
                    style={{ width: `${ratio > 0 ? Math.max(8, ratio) : 0}%` }}
                  >
                    {ratio > 0 && <div className="mx-2 mt-0.5 h-1 rounded-full bg-white/30" />}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 승인 / 거절 푸터 */}
      <div className="flex flex-wrap items-center justify-end gap-2.5 border-t-2 border-slate-100 pt-4 max-md:flex-col-reverse max-md:items-stretch">
        <ChunkyButton
          type="button"
          variant="outline"
          size="md"
          disabled={isSubmitting}
          onClick={() => onReject(draft)}
          className="max-md:min-h-11"
        >
          {rejectLabel}
        </ChunkyButton>
        <ChunkyButton
          type="button"
          variant="primary"
          size="md"
          disabled={isSubmitting}
          onClick={() => onApprove(draft)}
          className="max-md:min-h-11"
        >
          {isSubmitting ? '승인 처리 중...' : approveLabel}
        </ChunkyButton>
      </div>
    </StudyCard>
  );
}

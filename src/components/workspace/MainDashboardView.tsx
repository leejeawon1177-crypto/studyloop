'use client';

import React, { useMemo } from 'react';
import type { AgentState, DailyTask } from '@/types/agent';
import type { PlannedMission } from '@/lib/planner';
import type { StoredPlan } from '@/lib/planStore';
import type { WorkspaceViewId } from '@/components/WorkspaceSidebar';
import { formatLocalDate, formatMinutes } from '@/components/planner';
import MathText from '@/components/MathText';
import ChunkyButton from '@/components/ui/ChunkyButton';

export interface MainDashboardViewProps {
  courses: readonly AgentState[];
  activeCourse: AgentState;
  todayIso: string;
  activePlan: StoredPlan | null;
  todayTasks: readonly DailyTask[];
  todayAllMissions: readonly PlannedMission[];
  todayViewScope: 'course' | 'all';
  onChangeTodayViewScope: (scope: 'course' | 'all') => void;
  busyMissionIds: Record<string, boolean>;
  onToggleTask: (taskId: string) => void;
  onToggleIntegratedMission: (missionId: string, nextCompleted: boolean) => void;
  onSelectCourse: (courseId: string) => void;
  onNavigate: (view: WorkspaceViewId) => void;
}

function calcDaysUntil(todayIso: string, examDate: string): number | null {
  if (!todayIso || !examDate) return null;
  const start = Date.parse(`${todayIso}T00:00:00Z`);
  const end = Date.parse(`${examDate}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return Math.ceil((end - start) / 86_400_000);
}

export default function MainDashboardView({
  courses,
  activeCourse,
  todayIso,
  activePlan,
  todayTasks,
  todayAllMissions,
  todayViewScope,
  onChangeTodayViewScope,
  busyMissionIds,
  onToggleTask,
  onToggleIntegratedMission,
  onSelectCourse,
  onNavigate,
}: MainDashboardViewProps) {
  const courseNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of courses) {
      map.set(c.id, c.subject.trim() || '제목 없는 과목');
    }
    return map;
  }, [courses]);

  const nearestExam = useMemo(() => {
    const candidates = courses
      .map((c) => ({
        course: c,
        days: calcDaysUntil(todayIso, c.examDate),
      }))
      .filter((item): item is { course: AgentState; days: number } => item.days !== null)
      .sort((a, b) => a.days - b.days);
    return candidates.find((c) => c.days >= 0) ?? candidates[0] ?? null;
  }, [courses, todayIso]);

  const overallMastery = useMemo(() => {
    const allUnits = courses.flatMap((c) => c.units);
    if (allUnits.length === 0) return 0;
    const sum = allUnits.reduce((acc, u) => acc + u.mastery, 0);
    return Math.round(sum / allUnits.length);
  }, [courses]);

  const totalWeakUnits = useMemo(
    () => courses.reduce((sum, c) => sum + c.units.filter((u) => u.mastery < 70).length, 0),
    [courses]
  );

  const showingAllMissions = activePlan !== null && todayViewScope === 'all';
  const todayTotalCount = showingAllMissions ? todayAllMissions.length : todayTasks.length;
  const todayDoneCount = showingAllMissions
    ? todayAllMissions.filter((m) => m.status === 'COMPLETED').length
    : todayTasks.filter((t) => t.completed).length;
  const todayProgressPct =
    todayTotalCount > 0 ? Math.round((todayDoneCount / todayTotalCount) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* 핵심 요약 4지표 */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">오늘 미션 달성</p>
          <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-slate-900 tabular-nums">
            {todayDoneCount}
            <span className="text-sm font-semibold text-slate-400"> / {todayTotalCount}</span>
          </p>
          <p className="mt-1 text-[11px] font-medium text-slate-500 tabular-nums">
            진행률 {todayProgressPct}%
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">가장 가까운 시험</p>
          <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-[#1D4ED8] tabular-nums">
            {nearestExam
              ? nearestExam.days === 0
                ? 'D-Day'
                : nearestExam.days > 0
                  ? `D-${nearestExam.days}`
                  : `D+${Math.abs(nearestExam.days)}`
              : '미정'}
          </p>
          <p className="mt-1 truncate text-[11px] font-medium text-slate-500">
            {nearestExam ? nearestExam.course.subject || '제목 없는 과목' : '시험일을 등록하세요'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">전 과목 평균 숙달도</p>
          <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-slate-900 tabular-nums">
            {overallMastery}%
          </p>
          <p className="mt-1 text-[11px] font-medium text-slate-500 tabular-nums">
            보강 필요 단원 {totalWeakUnits}개
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">연속 학습 · 계획 상태</p>
          <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-slate-900 tabular-nums">
            {activeCourse.streak}일
          </p>
          <p className="mt-1 text-[11px] font-medium text-slate-500">
            {activePlan ? `통합 계획 v${activePlan.version} 활성` : '통합 계획 미승인'}
          </p>
        </div>
      </section>

      {/* 메인 2열: 오늘의 미션 + 과목별 현황 */}
      <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
        {/* 오늘의 학습 미션 */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 max-md:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                오늘의 학습 미션 {todayIso ? `· ${formatLocalDate(todayIso)}` : ''}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                체크 시 완료 시각이 저장되며 재계획 시에도 완료 이력이 보존됩니다.
              </p>
            </div>

            {activePlan && (
              <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => onChangeTodayViewScope('all')}
                  className={`rounded-md px-2.5 py-1 font-semibold transition ${
                    todayViewScope === 'all'
                      ? 'bg-white text-[#1D4ED8] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  전체 과목 ({todayAllMissions.length})
                </button>
                <button
                  type="button"
                  onClick={() => onChangeTodayViewScope('course')}
                  className={`rounded-md px-2.5 py-1 font-semibold transition ${
                    todayViewScope === 'course'
                      ? 'bg-white text-[#1D4ED8] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  현재 과목 ({todayTasks.length})
                </button>
              </div>
            )}
          </div>

          {/* 깔끔한 진행률 바 */}
          <div className="mt-3.5">
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-[#1D4ED8] transition-all duration-300"
                style={{ width: `${todayProgressPct}%` }}
              />
            </div>
          </div>

          <div className="mt-4 space-y-2">
            {showingAllMissions ? (
              todayAllMissions.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 px-4 py-7 text-center">
                  <p className="text-xs font-medium text-slate-500">
                    오늘 전체 과목에 배정된 미션이 없습니다.
                  </p>
                  <ChunkyButton
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => onNavigate('planner')}
                    className="mt-3"
                  >
                    학습계획 · 캘린더에서 일정 확인
                  </ChunkyButton>
                </div>
              ) : (
                todayAllMissions.map((mission) => {
                  const isCompleted = mission.status === 'COMPLETED';
                  const isBusy = !!busyMissionIds[mission.id];
                  const courseTitle = courseNameMap.get(mission.courseId) ?? mission.courseId;
                  return (
                    <label
                      key={mission.id}
                      className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 transition ${
                        isBusy ? 'cursor-wait opacity-65' : 'cursor-pointer'
                      } ${
                        isCompleted
                          ? 'border-emerald-200 bg-emerald-50/50'
                          : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        <input
                          type="checkbox"
                          checked={isCompleted}
                          disabled={isBusy}
                          onChange={() =>
                            onToggleIntegratedMission(mission.id, !isCompleted)
                          }
                          className="mt-0.5 size-4 shrink-0 accent-[#1D4ED8] max-md:size-5"
                        />
                        <div className={`min-w-0 flex-1 ${isCompleted ? 'line-through opacity-60' : ''}`}>
                          <p className="text-[11px] font-semibold text-[#1D4ED8]">{courseTitle}</p>
                          <MathText
                            content={mission.mission}
                            className="mt-0.5 text-sm font-semibold text-slate-900 [&_p]:mb-0"
                          />
                        </div>
                      </div>
                      <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 tabular-nums">
                        {isBusy ? '저장 중...' : formatMinutes(mission.estimatedMinutes)}
                      </span>
                    </label>
                  );
                })
              )
            ) : todayTasks.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 px-4 py-7 text-center">
                <p className="text-xs font-medium text-slate-500">
                  현재 과목에 배정된 오늘 미션이 없습니다.
                </p>
                <ChunkyButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => onNavigate('planner')}
                  className="mt-3"
                >
                  학습계획 수립하러 가기
                </ChunkyButton>
              </div>
            ) : (
              todayTasks.map((task) => {
                const isBusy = !!busyMissionIds[task.id];
                return (
                  <label
                    key={task.id}
                    className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 transition ${
                      isBusy ? 'cursor-wait opacity-65' : 'cursor-pointer'
                    } ${
                      task.completed
                        ? 'border-emerald-200 bg-emerald-50/50'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <input
                        type="checkbox"
                        checked={task.completed}
                        disabled={isBusy}
                        onChange={() => onToggleTask(task.id)}
                        className="mt-0.5 size-4 shrink-0 accent-[#1D4ED8] max-md:size-5"
                      />
                      <div className={`min-w-0 flex-1 ${task.completed ? 'line-through opacity-60' : ''}`}>
                        <p className="text-sm font-semibold text-slate-900">{task.unitTitle}</p>
                        <MathText
                          content={task.mission}
                          className="mt-0.5 text-xs text-slate-600 [&_p]:mb-0"
                        />
                      </div>
                    </div>
                    <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 tabular-nums">
                      {isBusy ? '저장 중...' : `${task.intensity} · ${task.estimatedMinutes}분`}
                    </span>
                  </label>
                );
              })
            )}
          </div>
        </section>

        {/* 과목별 현황 & 빠른 이동 */}
        <div className="space-y-5">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 max-md:p-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-sm font-bold text-slate-900">등록된 과목 ({courses.length})</h2>
              <button
                type="button"
                onClick={() => onNavigate('courses')}
                className="text-xs font-semibold text-[#1D4ED8] hover:underline"
              >
                전체 관리
              </button>
            </div>

            <div className="mt-3 space-y-2">
              {courses.map((course) => {
                const isSelected = course.id === activeCourse.id;
                const dDay = calcDaysUntil(todayIso, course.examDate);
                const mastery =
                  course.units.length > 0
                    ? Math.round(
                        course.units.reduce((acc, u) => acc + u.mastery, 0) / course.units.length
                      )
                    : 0;

                return (
                  <button
                    key={course.id}
                    type="button"
                    onClick={() => onSelectCourse(course.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition ${
                      isSelected
                        ? 'border-[#BFDBFE] bg-[#EEF5FF]'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-slate-900">
                        {course.subject.trim() || '제목 없는 과목'}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                        단원 {course.units.length}개 · 숙달도 {mastery}%
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                        dDay !== null && dDay <= 3
                          ? 'bg-rose-50 text-rose-700'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {dDay === null
                        ? '미정'
                        : dDay === 0
                          ? 'D-Day'
                          : dDay > 0
                            ? `D-${dDay}`
                            : `D+${Math.abs(dDay)}`}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 max-md:p-4">
            <h2 className="text-sm font-bold text-slate-900">바로 실행</h2>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'pdf-viewer', label: 'PDF 원문 열람' },
                  { id: 'planner', label: '학습계획 · 캘린더' },
                  { id: 'tutor', label: 'AI 스캐폴딩 튜터' },
                  { id: 'quiz', label: '적응형 퀴즈' },
                  { id: 'mastery', label: '숙달도 · 취약점' },
                  { id: 'replan', label: '계획 변경 검토' },
                ] as const
              ).map((shortcut) => (
                <button
                  key={shortcut.id}
                  type="button"
                  onClick={() => onNavigate(shortcut.id)}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-left text-xs font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-100"
                >
                  {shortcut.label}
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

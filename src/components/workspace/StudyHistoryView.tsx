'use client';

import React, { useMemo } from 'react';
import type { AgentState } from '@/types/agent';
import type { StoredPlan } from '@/lib/planStore';
import {
  formatLocalDate,
  formatMinutes,
  formatSeoulTimestamp,
  MISSION_KIND_META,
} from '@/components/planner';
import MathText from '@/components/MathText';

export interface StudyHistoryViewProps {
  courses: readonly AgentState[];
  activePlan: StoredPlan | null;
}

export default function StudyHistoryView({
  courses,
  activePlan,
}: StudyHistoryViewProps) {
  const courseNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of courses) {
      map.set(c.id, c.subject.trim() || '제목 없는 과목');
    }
    return map;
  }, [courses]);

  const completedIntegratedMissions = useMemo(() => {
    if (!activePlan) return [];
    return activePlan.missions
      .filter((m) => m.status === 'COMPLETED')
      .sort((a, b) => (b.completedAt ?? b.scheduledDate).localeCompare(a.completedAt ?? a.scheduledDate));
  }, [activePlan]);

  const totalCompletedMinutes = useMemo(() => {
    if (completedIntegratedMissions.length > 0) {
      return completedIntegratedMissions.reduce((sum, m) => sum + m.estimatedMinutes, 0);
    }
    return courses.reduce(
      (sum, c) =>
        sum + c.plan.filter((t) => t.completed).reduce((acc, t) => acc + t.estimatedMinutes, 0),
      0
    );
  }, [completedIntegratedMissions, courses]);

  const totalCompletedCount = useMemo(() => {
    if (completedIntegratedMissions.length > 0) return completedIntegratedMissions.length;
    return courses.reduce((sum, c) => sum + c.plan.filter((t) => t.completed).length, 0);
  }, [completedIntegratedMissions, courses]);

  const totalWrongNotes = useMemo(
    () => courses.reduce((sum, c) => sum + c.wrongNotes.length, 0),
    [courses]
  );

  const totalHints = useMemo(
    () => courses.reduce((sum, c) => sum + c.hintCount, 0),
    [courses]
  );

  const courseBreakdown = useMemo(() => {
    return courses.map((course) => {
      const courseMissions = activePlan
        ? activePlan.missions.filter((m) => m.courseId === course.id)
        : [];
      const doneMinutes = activePlan
        ? courseMissions
            .filter((m) => m.status === 'COMPLETED')
            .reduce((sum, m) => sum + m.estimatedMinutes, 0)
        : course.plan
            .filter((t) => t.completed)
            .reduce((sum, t) => sum + t.estimatedMinutes, 0);
      const totalMinutes = activePlan
        ? courseMissions.reduce((sum, m) => sum + m.estimatedMinutes, 0)
        : course.plan.reduce((sum, t) => sum + t.estimatedMinutes, 0);
      const avgMastery =
        course.units.length > 0
          ? Math.round(
              course.units.reduce((sum, u) => sum + u.mastery, 0) / course.units.length
            )
          : 0;
      return {
        id: course.id,
        title: course.subject.trim() || '제목 없는 과목',
        doneMinutes,
        totalMinutes,
        avgMastery,
        wrongCount: course.wrongNotes.length,
        hintCount: course.hintCount,
      };
    });
  }, [courses, activePlan]);

  return (
    <div className="space-y-6">
      {/* 누적 지표 요약 */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">누적 완료 학습시간</p>
          <p className="mt-1.5 text-2xl font-extrabold text-slate-900 tabular-nums">
            {formatMinutes(totalCompletedMinutes)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">완료 미션 수</p>
          <p className="mt-1.5 text-2xl font-extrabold text-[#1D4ED8] tabular-nums">
            {totalCompletedCount}건
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">미검토 오답노트</p>
          <p className="mt-1.5 text-2xl font-extrabold text-rose-600 tabular-nums">
            {totalWrongNotes}건
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">누적 튜터 힌트</p>
          <p className="mt-1.5 text-2xl font-extrabold text-slate-900 tabular-nums">
            {totalHints}회
          </p>
        </div>
      </section>

      {/* 과목별 학습 진척 요약 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 max-md:p-4">
        <h2 className="text-sm font-bold text-slate-900">과목별 진척 및 파일럿 요약</h2>
        <p className="mt-0.5 text-xs text-slate-500">
          전체 등록 과목의 배정 시간 대비 완료율, 평균 숙달도, 오답노트 현황을 한눈에 확인합니다.
        </p>

        <div className="mt-4 space-y-3">
          {courseBreakdown.map((row) => {
            const pct =
              row.totalMinutes > 0
                ? Math.min(100, Math.round((row.doneMinutes / row.totalMinutes) * 100))
                : 0;
            return (
              <div
                key={row.id}
                className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-slate-900">{row.title}</span>
                  <span className="font-semibold text-slate-600 tabular-nums">
                    완료 {formatMinutes(row.doneMinutes)} / 배정 {formatMinutes(row.totalMinutes)} ({pct}%)
                  </span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full rounded-full bg-[#1D4ED8] transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-slate-500 tabular-nums">
                  <span>평균 숙달도 {row.avgMastery}%</span>
                  <span>오답노트 {row.wrongCount}건</span>
                  <span>튜터 질문 {row.hintCount}회</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 완료 미션 타임라인 */}
      <section className="rounded-2xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-6 py-4 max-md:px-4">
          <h3 className="text-sm font-bold text-slate-900">완료 미션 타임라인 (Asia/Seoul)</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            {activePlan
              ? `승인된 통합 계획 v${activePlan.version} 기준 완료 보존 기록입니다.`
              : '통합 계획을 승인하고 미션을 완료하면 완료 시각과 함께 이력이 누적됩니다.'}
          </p>
        </div>

        {completedIntegratedMissions.length === 0 ? (
          <p className="px-6 py-10 text-center text-xs text-slate-400">
            아직 완료 기록이 없습니다. 메인 대시보드에서 오늘의 미션을 체크하면 이곳에 자동
            기록됩니다.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {completedIntegratedMissions.map((m) => {
              const kindMeta = MISSION_KIND_META[m.kind];
              const courseTitle = courseNameMap.get(m.courseId) ?? m.courseId;
              return (
                <div
                  key={m.id}
                  className="flex flex-wrap items-start justify-between gap-2 px-6 py-3.5 text-xs max-md:px-4"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                        {courseTitle}
                      </span>
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${kindMeta.badgeClass}`}
                      >
                        {kindMeta.label}
                      </span>
                      <span className="text-[11px] text-slate-400 tabular-nums">
                        예정 {formatLocalDate(m.scheduledDate)} · 완료{' '}
                        {formatSeoulTimestamp(m.completedAt)}
                      </span>
                    </div>
                    <MathText
                      content={m.mission}
                      className="text-sm font-semibold text-slate-800 [&_p]:mb-0"
                    />
                  </div>
                  <span className="shrink-0 rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700 tabular-nums">
                    +{formatMinutes(m.estimatedMinutes)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

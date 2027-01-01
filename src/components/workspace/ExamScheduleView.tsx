'use client';

import React, { useMemo } from 'react';
import type { AgentState, Level3 } from '@/types/agent';
import type { Exam } from '@/lib/planner';
import type { WorkspaceViewId } from '@/components/WorkspaceSidebar';
import { formatLocalDate, formatMinutes } from '@/components/planner';
import MathText from '@/components/MathText';
import ChunkyButton from '@/components/ui/ChunkyButton';

export interface ExamScheduleViewProps {
  courses: readonly AgentState[];
  activeCourse: AgentState;
  todayIso: string;
  exams: readonly Exam[];
  onExamsChange: (nextExams: Exam[]) => void;
  onSelectCourse: (courseId: string) => void;
  onUpdateCourseExamDate: (courseId: string, examDate: string) => void;
  onUpdateUnitImportance: (unitId: string, importance: Level3) => void;
  onRemoveUnit: (unitId: string) => void;
  onNavigate: (view: WorkspaceViewId) => void;
}

function daysBetween(todayIso: string, examDate: string): number | null {
  if (!todayIso || !examDate) return null;
  const s = Date.parse(`${todayIso}T00:00:00Z`);
  const e = Date.parse(`${examDate}T00:00:00Z`);
  if (!Number.isFinite(s) || !Number.isFinite(e)) return null;
  return Math.ceil((e - s) / 86_400_000);
}

export default function ExamScheduleView({
  courses,
  activeCourse,
  todayIso,
  exams,
  onExamsChange,
  onSelectCourse,
  onUpdateCourseExamDate,
  onUpdateUnitImportance,
  onRemoveUnit,
  onNavigate,
}: ExamScheduleViewProps) {
  const examByCourseId = useMemo(() => {
    const map = new Map<string, Exam>();
    for (const exam of exams) {
      map.set(exam.courseId, exam);
    }
    return map;
  }, [exams]);

  const sortedCourses = useMemo(
    () =>
      [...courses].sort((a, b) => (a.examDate || '9999-12-31').localeCompare(b.examDate || '9999-12-31')),
    [courses]
  );

  const handleUpdateDeduction = (courseId: string, rawMinutes: number) => {
    const safeMinutes = Math.max(0, Math.min(1440, Math.round(Number.isFinite(rawMinutes) ? rawMinutes : 0)));
    const targetExam = examByCourseId.get(courseId);
    if (!targetExam) return;
    onExamsChange(
      exams.map((exam) =>
        exam.id === targetExam.id ? { ...exam, minutes: safeMinutes } : exam
      )
    );
  };

  return (
    <div className="space-y-6">
      {/* 전 과목 시험 타임라인 */}
      <section className="rounded-2xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-6 py-4 max-md:px-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900">전체 과목 시험 일정 및 당일 차감 설정</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              시험 당일에는 해당 과목 신규 미션이 배정되지 않으며, 차감 시간을 0분으로 설정하면
              당일 시간 차감을 해제합니다.
            </p>
          </div>
          <ChunkyButton
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => onNavigate('planner')}
            className="max-md:w-full"
          >
            학습계획 · 캘린더에 반영 →
          </ChunkyButton>
        </div>

        <div className="divide-y divide-slate-100">
          {sortedCourses.map((course) => {
            const dDay = daysBetween(todayIso, course.examDate);
            const exam = examByCourseId.get(course.id);
            const deduction = exam?.minutes ?? 120;
            const isSelected = course.id === activeCourse.id;

            return (
              <div
                key={course.id}
                className={`flex flex-wrap items-center justify-between gap-3 px-6 py-4 max-md:px-4 ${
                  isSelected ? 'bg-[#F8FBFF]' : ''
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectCourse(course.id)}
                      className="truncate text-sm font-bold text-slate-900 hover:text-[#1D4ED8]"
                    >
                      {course.subject.trim() || '제목 없는 과목'}
                    </button>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[11px] font-bold tabular-nums ${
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
                            : `지난 시험 (D+${Math.abs(dDay)})`}
                    </span>
                    <span className="text-xs text-slate-500">
                      {course.examDate ? formatLocalDate(course.examDate) : '날짜 미입력'} · 단원{' '}
                      {course.units.length}개
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <input
                    type="date"
                    aria-label={`${course.subject} 시험일`}
                    value={course.examDate}
                    onChange={(e) => onUpdateCourseExamDate(course.id, e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-[#1D4ED8] focus:outline-none"
                  />
                  {exam && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-slate-500">당일 차감</span>
                      <input
                        type="number"
                        min={0}
                        max={1440}
                        step={30}
                        aria-label={`${course.subject} 시험 당일 차감(분)`}
                        value={deduction}
                        onChange={(e) => handleUpdateDeduction(course.id, Number(e.target.value))}
                        className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-center text-xs font-bold tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                      />
                      <span className="text-[11px] text-slate-500">
                        {deduction === 0 ? '해제' : formatMinutes(deduction)}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 선택 과목 시험 범위(단원 및 가중치) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 max-md:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              선택 과목 단원 범위 및 가중치 · {activeCourse.subject.trim() || '제목 없는 과목'}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              중요도(상=5 / 중=3 / 하=1)를 조정하면 다중 과목 학습계획 배정 우선순위에 즉시
              반영됩니다.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('materials')}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            강의자료에서 단원 추가/재분석
          </button>
        </div>

        {activeCourse.units.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center">
            <p className="text-xs font-medium text-slate-500">
              확정된 단원이 없습니다. 강의자료 업로드 화면에서 단원을 추출해 주세요.
            </p>
          </div>
        ) : (
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {activeCourse.units.map((unit) => (
              <div
                key={unit.id}
                className="rounded-xl border border-slate-200 bg-slate-50/50 p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <MathText
                    content={unit.title}
                    className="text-sm font-bold text-slate-900 [&_p]:mb-0"
                  />
                  <button
                    type="button"
                    onClick={() => onRemoveUnit(unit.id)}
                    className="shrink-0 text-xs font-semibold text-slate-400 hover:text-rose-600"
                  >
                    제외
                  </button>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
                  <label className="font-semibold text-slate-600">중요도</label>
                  <select
                    value={unit.importance}
                    onChange={(e) => onUpdateUnitImportance(unit.id, e.target.value as Level3)}
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold"
                  >
                    <option value="상">상 (5)</option>
                    <option value="중">중 (3)</option>
                    <option value="하">하 (1)</option>
                  </select>
                  <span className="text-slate-500">난이도 {unit.difficulty}</span>
                  <span className="text-slate-500 tabular-nums">
                    · 숙달도 {unit.attempts === 0 ? '미응시' : `${unit.mastery}%`}
                  </span>
                </div>

                {unit.keyConcepts.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {unit.keyConcepts.map((concept, idx) => (
                      <span
                        key={idx}
                        className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600"
                      >
                        <MathText content={concept} className="inline [&_p]:mb-0 [&_p]:inline" />
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

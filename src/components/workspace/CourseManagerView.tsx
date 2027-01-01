'use client';

import React, { useState } from 'react';
import type { AgentState } from '@/types/agent';
import type { WorkspaceViewId } from '@/components/WorkspaceSidebar';
import ChunkyButton from '@/components/ui/ChunkyButton';

export interface CourseManagerViewProps {
  courses: readonly AgentState[];
  activeCourseId: string;
  todayIso: string;
  onSelectCourse: (courseId: string) => void;
  onAddCourse: (initialSubject?: string) => Promise<void> | void;
  onDeleteCourse: (courseId: string) => Promise<void> | void;
  onResetActiveCourse: () => void;
  onUpdateActiveCourse: (updater: (prev: AgentState) => AgentState) => void;
  onNavigate: (view: WorkspaceViewId) => void;
}

function getDaysLeftLabel(todayIso: string, examDate: string): string {
  if (!todayIso || !examDate) return '시험일 미정';
  const s = Date.parse(`${todayIso}T00:00:00Z`);
  const e = Date.parse(`${examDate}T00:00:00Z`);
  if (!Number.isFinite(s) || !Number.isFinite(e)) return '시험일 미정';
  const diff = Math.ceil((e - s) / 86_400_000);
  if (diff === 0) return 'D-Day';
  return diff > 0 ? `D-${diff}` : `D+${Math.abs(diff)}`;
}

export default function CourseManagerView({
  courses,
  activeCourseId,
  todayIso,
  onSelectCourse,
  onAddCourse,
  onDeleteCourse,
  onResetActiveCourse,
  onUpdateActiveCourse,
  onNavigate,
}: CourseManagerViewProps) {
  const [newSubjectName, setNewSubjectName] = useState('');
  const activeCourse = courses.find((c) => c.id === activeCourseId) ?? courses[0] ?? null;

  const handleCreate = async () => {
    const trimmed = newSubjectName.trim();
    await onAddCourse(trimmed || undefined);
    setNewSubjectName('');
  };

  return (
    <div className="space-y-6">
      {/* 새 과목 추가 바 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 max-md:p-4">
        <h2 className="text-sm font-bold text-slate-900">새 전공 과목 추가</h2>
        <p className="mt-0.5 text-xs text-slate-500">
          여러 과목을 등록해 두면 학습계획 엔진이 전체 시험일과 가용시간을 통합 계산합니다.
        </p>

        <div className="mt-3.5 flex flex-wrap gap-2">
          <input
            value={newSubjectName}
            onChange={(e) => setNewSubjectName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleCreate();
            }}
            placeholder="과목명을 입력하세요 (예: 재료열역학 2, 공업수학, 유기화학)"
            className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
          />
          <ChunkyButton
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void handleCreate()}
            className="max-md:w-full"
          >
            + 과목 추가
          </ChunkyButton>
        </div>
      </section>

      {/* 등록 과목 카드 그리드 */}
      <section className="grid gap-3 md:grid-cols-2">
        {courses.map((course) => {
          const isActive = course.id === activeCourse?.id;
          const mastery =
            course.units.length > 0
              ? Math.round(
                  course.units.reduce((acc, u) => acc + u.mastery, 0) / course.units.length
                )
              : 0;

          return (
            <div
              key={course.id}
              className={`flex flex-col justify-between rounded-2xl border p-5 transition ${
                isActive
                  ? 'border-[#93C5FD] bg-[#F8FBFF]'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isActive && (
                        <span className="rounded-md bg-[#EEF5FF] px-2 py-0.5 text-[10px] font-bold text-[#1D4ED8]">
                          현재 선택됨
                        </span>
                      )}
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600 tabular-nums">
                        {getDaysLeftLabel(todayIso, course.examDate)}
                      </span>
                    </div>
                    <h3 className="mt-1.5 truncate text-base font-bold text-slate-900">
                      {course.subject.trim() || '제목 없는 과목'}
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={() => void onDeleteCourse(course.id)}
                    className="shrink-0 rounded-lg px-2 py-1 text-xs font-semibold text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    삭제
                  </button>
                </div>

                <dl className="mt-3 grid grid-cols-3 gap-2 rounded-xl border border-slate-200/80 bg-white p-2.5 text-center text-xs">
                  <div>
                    <dt className="text-[10px] text-slate-400">시험일</dt>
                    <dd className="mt-0.5 font-bold text-slate-800 tabular-nums">
                      {course.examDate || '-'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] text-slate-400">단원 수</dt>
                    <dd className="mt-0.5 font-bold text-slate-800 tabular-nums">
                      {course.units.length}개
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] text-slate-400">평균 숙달도</dt>
                    <dd className="mt-0.5 font-bold text-slate-800 tabular-nums">{mastery}%</dd>
                  </div>
                </dl>

                {course.examTrend && (
                  <p className="mt-2.5 line-clamp-2 text-xs text-slate-500">
                    출제 경향: {course.examTrend}
                  </p>
                )}
              </div>

              <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                {!isActive && (
                  <button
                    type="button"
                    onClick={() => onSelectCourse(course.id)}
                    className="rounded-lg bg-[#111827] px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    이 과목 선택
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onSelectCourse(course.id);
                    onNavigate('materials');
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  자료 · 단원 편집
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSelectCourse(course.id);
                    onNavigate('exams');
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  시험 범위
                </button>
              </div>
            </div>
          );
        })}
      </section>

      {/* 선택된 과목 기본 정보 상세 편집 */}
      {activeCourse && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 max-md:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                선택 과목 상세 설정 · {activeCourse.subject.trim() || '제목 없는 과목'}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                변경 사항은 0.8초 뒤 자동으로 저장됩니다.
              </p>
            </div>
            <button
              type="button"
              onClick={onResetActiveCourse}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
            >
              현재 과목 내용 초기화
            </button>
          </div>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">과목명</label>
              <input
                value={activeCourse.subject}
                onChange={(e) =>
                  onUpdateActiveCourse((prev) => ({ ...prev, subject: e.target.value }))
                }
                placeholder="예: 재료열역학 2"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                시험 일자 (D-Day)
              </label>
              <input
                type="date"
                value={activeCourse.examDate}
                onChange={(e) =>
                  onUpdateActiveCourse((prev) => ({ ...prev, examDate: e.target.value }))
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
            <div className="md:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                교수 출제 경향 및 시험 범위 메모
              </label>
              <input
                value={activeCourse.examTrend}
                onChange={(e) =>
                  onUpdateActiveCourse((prev) => ({ ...prev, examTrend: e.target.value }))
                }
                placeholder="예: 유도 증명 40%, 상평형도 해석 및 계산 60%, 강의노트 예제 변형 다수"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

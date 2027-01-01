'use client';

import React, { useMemo, useState } from 'react';
import type { DayBudget, Exam, LocalDate } from '@/lib/planner';
import { seoulDate } from '@/lib/planner';
import ChunkyButton from '@/components/ui/ChunkyButton';
import StudyCard from '@/components/ui/StudyCard';
import {
  buildCourseNameMap,
  clampNonNegativeInteger,
  DEFAULT_EXAM_DEDUCTION_MINUTES,
  formatLocalDate,
  formatMinutes,
  MAX_DAY_MINUTES,
  SLOT_MINUTES,
  type PlannerCourseMeta,
} from './plannerUiTypes';

export interface DailyBudgetSettingsCardProps {
  /** 전체 과목 공통 일일 기본 가용시간 (정수 분 단위, 0~1440) */
  dailyBaseMinutes: number;
  onDailyBaseMinutesChange: (nextMinutes: number) => void;
  /** 일자별 시간 예산 및 개인 일정 목록 */
  days: readonly DayBudget[];
  onDaysChange: (nextDays: DayBudget[]) => void;
  /** 시험 목록 (선택 — 전달 시 시험 당일 차감 시간 수정 및 미리보기 반영) */
  exams?: readonly Exam[];
  onExamsChange?: (nextExams: Exam[]) => void;
  /** 과목명 표시용 메타데이터 (선택) */
  courses?: readonly PlannerCourseMeta[];
  /** 새 개인 일정 추가 시 기본 날짜 (YYYY-MM-DD, Asia/Seoul 기준) */
  defaultStartDate?: LocalDate;
  disabled?: boolean;
  onSubmit?: () => void;
  submitLabel?: string;
}

const BASE_PRESETS_MINUTES = [120, 180, 240, 360] as const;

export default function DailyBudgetSettingsCard({
  dailyBaseMinutes,
  onDailyBaseMinutesChange,
  days,
  onDaysChange,
  exams = [],
  onExamsChange,
  courses,
  defaultStartDate,
  disabled = false,
  onSubmit,
  submitLabel = '통합 학습계획 초안 계산하기',
}: DailyBudgetSettingsCardProps) {
  const [newDate, setNewDate] = useState<LocalDate>(
    () => defaultStartDate ?? seoulDate(new Date())
  );
  const [newBlockedMinutes, setNewBlockedMinutes] = useState<number>(60);
  const [inputNotice, setInputNotice] = useState<string>('');

  const courseMap = useMemo(() => buildCourseNameMap(courses), [courses]);

  // 시험 당일 차감 합계 (examId 중복 차감 없이 시험 설정값 우선)
  const examMinutesByDate = useMemo(() => {
    const map = new Map<LocalDate, number>();
    for (const exam of exams) {
      const minutes = clampNonNegativeInteger(
        exam.minutes ?? DEFAULT_EXAM_DEDUCTION_MINUTES,
        MAX_DAY_MINUTES
      );
      map.set(exam.date, clampNonNegativeInteger((map.get(exam.date) ?? 0) + minutes));
    }
    return map;
  }, [exams]);

  const sortedDays = useMemo(
    () => [...days].sort((a, b) => a.date.localeCompare(b.date)),
    [days]
  );

  const handleBaseMinutesUpdate = (raw: number) => {
    const nextBase = clampNonNegativeInteger(raw, MAX_DAY_MINUTES);
    onDailyBaseMinutesChange(nextBase);
    if (days.length > 0) {
      onDaysChange(days.map((day) => ({ ...day, baseMinutes: nextBase })));
    }
  };

  const handleAddOrMergePersonalSchedule = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(newDate)) {
      setInputNotice('YYYY-MM-DD 형식의 유효한 날짜를 선택해 주세요.');
      return;
    }
    const safeBlocked = clampNonNegativeInteger(newBlockedMinutes, MAX_DAY_MINUTES);
    const existing = days.find((d) => d.date === newDate);

    if (existing) {
      onDaysChange(
        days.map((d) =>
          d.date === newDate
            ? {
                ...d,
                baseMinutes: dailyBaseMinutes,
                blockedMinutes: clampNonNegativeInteger(
                  d.blockedMinutes + safeBlocked,
                  MAX_DAY_MINUTES
                ),
              }
            : d
        )
      );
      setInputNotice(`${newDate} 개인 일정에 ${formatMinutes(safeBlocked)}을 합산했습니다.`);
      return;
    }

    onDaysChange(
      [
        ...days,
        {
          date: newDate,
          baseMinutes: dailyBaseMinutes,
          blockedMinutes: safeBlocked,
        },
      ].sort((a, b) => a.date.localeCompare(b.date))
    );
    setInputNotice('');
  };

  const handleUpdateDayBlocked = (date: LocalDate, nextBlocked: number) => {
    const safeBlocked = clampNonNegativeInteger(nextBlocked, MAX_DAY_MINUTES);
    onDaysChange(
      days.map((d) =>
        d.date === date ? { ...d, baseMinutes: dailyBaseMinutes, blockedMinutes: safeBlocked } : d
      )
    );
  };

  const handleRemoveDay = (date: LocalDate) => {
    onDaysChange(days.filter((d) => d.date !== date));
  };

  const handleUpdateExamMinutes = (examId: string, nextMinutes: number) => {
    if (!onExamsChange) return;
    const safeMinutes = clampNonNegativeInteger(nextMinutes, MAX_DAY_MINUTES);
    onExamsChange(
      exams.map((exam) => (exam.id === examId ? { ...exam, minutes: safeMinutes } : exam))
    );
  };

  return (
    <StudyCard className="space-y-5 max-md:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-extrabold text-slate-900">
            전체 일일 가용시간 및 개인 일정 설정
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            모든 과목이 공유하는 하루 기본 학습 시간(Asia/Seoul 기준)과 개인 일정·시험 당일 차감을
            설정합니다. 배정은 30분 슬롯 단위로 자동 계산됩니다.
          </p>
        </div>
        <span className="rounded-xl border-2 border-[#BEE8FF] bg-[#F0FAFF] px-3 py-1 text-xs font-extrabold text-[#1899D6]">
          기본 {formatMinutes(dailyBaseMinutes)} / 일
        </span>
      </div>

      {/* 1. 공통 일일 가용시간 */}
      <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-slate-50 p-4 max-md:p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="planner-daily-base-minutes"
            className="text-xs font-extrabold text-slate-800"
          >
            ① 하루 전체 기본 가용시간 (분 단위, 0~1440분)
          </label>
          <span className="text-xs font-bold text-[#46A302] tabular-nums">
            최대 {Math.floor(dailyBaseMinutes / SLOT_MINUTES)}슬롯 (
            {formatMinutes(Math.floor(dailyBaseMinutes / SLOT_MINUTES) * SLOT_MINUTES)})
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ChunkyButton
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled || dailyBaseMinutes <= 0}
            onClick={() => handleBaseMinutesUpdate(dailyBaseMinutes - SLOT_MINUTES)}
            aria-label="하루 기본 가용시간 30분 줄이기"
            className="max-md:min-h-11"
          >
            -30분
          </ChunkyButton>

          <div className="flex items-center gap-1.5">
            <input
              id="planner-daily-base-minutes"
              type="number"
              min={0}
              max={MAX_DAY_MINUTES}
              step={10}
              disabled={disabled}
              value={dailyBaseMinutes}
              onChange={(e) => handleBaseMinutesUpdate(Number(e.target.value))}
              className="w-24 rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-center text-sm font-extrabold text-slate-900 tabular-nums focus:border-[#1CB0F6] focus:outline-none max-md:min-h-11"
            />
            <span className="text-xs font-bold text-slate-600">분</span>
          </div>

          <ChunkyButton
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled || dailyBaseMinutes >= MAX_DAY_MINUTES}
            onClick={() => handleBaseMinutesUpdate(dailyBaseMinutes + SLOT_MINUTES)}
            aria-label="하루 기본 가용시간 30분 늘리기"
            className="max-md:min-h-11"
          >
            +30분
          </ChunkyButton>

          <div className="flex flex-wrap items-center gap-1.5 sm:ml-auto">
            {BASE_PRESETS_MINUTES.map((preset) => (
              <ChunkyButton
                key={preset}
                type="button"
                variant={dailyBaseMinutes === preset ? 'secondary' : 'outline'}
                size="sm"
                disabled={disabled}
                onClick={() => handleBaseMinutesUpdate(preset)}
                className="max-md:min-h-11"
              >
                {formatMinutes(preset)}
              </ChunkyButton>
            ))}
          </div>
        </div>
      </div>

      {/* 2. 시험 당일 차감 시간 (선택) */}
      {exams.length > 0 && (
        <div className="space-y-2.5 rounded-2xl border-2 border-slate-200 bg-white p-4 max-md:p-3.5">
          <div>
            <h3 className="text-xs font-extrabold text-slate-800">
              ② 시험 당일 차감 시간 (기본 120분 · 0분 설정 시 차감 해제)
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              시험 당일에는 해당 과목 신규 미션이 배정되지 않으며, 개인 일정에 같은 시험이
              연결되어 있어도 중복 차감되지 않습니다.
            </p>
          </div>

          <div className="space-y-2">
            {exams.map((exam) => {
              const currentMinutes = exam.minutes ?? DEFAULT_EXAM_DEDUCTION_MINUTES;
              const courseName = courseMap.get(exam.courseId) ?? exam.courseId;
              return (
                <div
                  key={exam.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-slate-100 bg-slate-50 px-3 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-lg bg-[#FFF4E6] px-2 py-0.5 text-[11px] font-extrabold text-[#FF9600]">
                        {formatLocalDate(exam.date)}
                      </span>
                      <span className="truncate text-xs font-extrabold text-slate-900">
                        {courseName}
                      </span>
                      {currentMinutes === 0 && (
                        <span className="rounded-lg bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                          차감 해제
                        </span>
                      )}
                    </div>
                  </div>

                  {onExamsChange ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        max={MAX_DAY_MINUTES}
                        step={30}
                        disabled={disabled}
                        aria-label={`${courseName} 시험 당일 차감 분`}
                        value={currentMinutes}
                        onChange={(e) =>
                          handleUpdateExamMinutes(exam.id, Number(e.target.value))
                        }
                        className="w-20 rounded-xl border-2 border-slate-200 bg-white px-2.5 py-1.5 text-center text-xs font-extrabold tabular-nums focus:border-[#1CB0F6] focus:outline-none max-md:min-h-11"
                      />
                      <span className="text-xs font-semibold text-slate-500">분</span>
                      <ChunkyButton
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={disabled}
                        onClick={() =>
                          handleUpdateExamMinutes(
                            exam.id,
                            currentMinutes === 0 ? DEFAULT_EXAM_DEDUCTION_MINUTES : 0
                          )
                        }
                        className="px-2 py-1 text-[11px] max-md:min-h-11"
                      >
                        {currentMinutes === 0 ? '120분 복원' : '차감 해제'}
                      </ChunkyButton>
                    </div>
                  ) : (
                    <span className="text-xs font-bold text-slate-700 tabular-nums">
                      -{formatMinutes(currentMinutes)}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 3. 일자별 개인 일정 입력 */}
      <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4 max-md:p-3.5">
        <div>
          <h3 className="text-xs font-extrabold text-slate-800">
            {exams.length > 0 ? '③' : '②'} 날짜별 개인 일정(학습 불가 시간) 등록
          </h3>
          <p className="mt-0.5 text-[11px] text-slate-500">
            수업·아르바이트·약속 등 학습할 수 없는 시간을 분 단위로 입력하면 해당 날짜의 가용
            슬롯에서 자동 차감됩니다. (음수 방지 0분 처리)
          </p>
        </div>

        <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
          <input
            type="date"
            aria-label="개인 일정 날짜"
            disabled={disabled}
            value={newDate}
            onChange={(e) => setNewDate(e.target.value)}
            className="min-w-0 rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 focus:border-[#1CB0F6] focus:outline-none max-md:min-h-11"
          />
          <div className="flex items-center gap-1.5">
            <input
              type="number"
              min={0}
              max={MAX_DAY_MINUTES}
              step={30}
              aria-label="개인 일정 소요 시간(분)"
              disabled={disabled}
              value={newBlockedMinutes}
              onChange={(e) =>
                setNewBlockedMinutes(clampNonNegativeInteger(Number(e.target.value)))
              }
              className="w-24 rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-center text-xs font-extrabold tabular-nums focus:border-[#1CB0F6] focus:outline-none max-md:min-h-11"
            />
            <span className="shrink-0 text-xs font-bold text-slate-600">분 차감</span>
          </div>
          <ChunkyButton
            type="button"
            variant="secondary"
            size="sm"
            disabled={disabled}
            onClick={handleAddOrMergePersonalSchedule}
            className="max-md:min-h-11"
          >
            + 일정 반영
          </ChunkyButton>
        </div>

        {inputNotice && (
          <p className="rounded-xl bg-[#F0FAFF] px-3 py-2 text-xs font-semibold text-[#1899D6]">
            {inputNotice}
          </p>
        )}

        {sortedDays.length === 0 ? (
          <p className="rounded-xl border-2 border-dashed border-slate-200 px-3 py-4 text-center text-xs text-slate-400">
            등록된 일자별 예산/개인 일정이 없습니다. 위에서 날짜를 추가하거나 기본 가용시간으로
            계산할 수 있습니다.
          </p>
        ) : (
          <div className="space-y-2">
            {sortedDays.map((day) => {
              const extraPersonalEvents = (day.events ?? [])
                .filter((ev) => ev.examId === undefined)
                .reduce((sum, ev) => sum + clampNonNegativeInteger(ev.minutes), 0);
              const linkedExamEventsCount = (day.events ?? []).filter(
                (ev) => ev.examId !== undefined
              ).length;
              const personalTotal = day.blockedMinutes + extraPersonalEvents;
              const examDeduction = examMinutesByDate.get(day.date) ?? 0;
              const available = Math.max(0, dailyBaseMinutes - personalTotal - examDeduction);
              const slotMinutes = Math.floor(available / SLOT_MINUTES) * SLOT_MINUTES;

              return (
                <div
                  key={day.date}
                  className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border-2 border-slate-200 bg-slate-50/70 p-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-extrabold text-slate-900">
                        {formatLocalDate(day.date)}
                      </span>
                      {examDeduction > 0 && (
                        <span className="rounded-lg bg-[#FFF4E6] px-2 py-0.5 text-[10px] font-extrabold text-[#FF9600]">
                          시험 -{formatMinutes(examDeduction)}
                        </span>
                      )}
                      {linkedExamEventsCount > 0 && (
                        <span className="rounded-lg bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                          시험 연동 일정 {linkedExamEventsCount}건 (중복 차감 방지)
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] font-semibold text-slate-600 tabular-nums">
                      예상 가용{' '}
                      <span
                        className={
                          slotMinutes > 0 ? 'font-extrabold text-[#46A302]' : 'font-extrabold text-[#EA2B2B]'
                        }
                      >
                        {formatMinutes(available)}
                      </span>{' '}
                      (30분 배정 슬롯 {formatMinutes(slotMinutes)})
                      {extraPersonalEvents > 0 && (
                        <span className="text-slate-400">
                          {' '}
                          · 개별 일정 +{formatMinutes(extraPersonalEvents)} 포함
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <label className="sr-only" htmlFor={`blocked-${day.date}`}>
                      {day.date} 개인 일정 차감(분)
                    </label>
                    <input
                      id={`blocked-${day.date}`}
                      type="number"
                      min={0}
                      max={MAX_DAY_MINUTES}
                      step={30}
                      disabled={disabled}
                      value={day.blockedMinutes}
                      onChange={(e) =>
                        handleUpdateDayBlocked(day.date, Number(e.target.value))
                      }
                      className="w-20 rounded-xl border-2 border-slate-200 bg-white px-2 py-1.5 text-center text-xs font-extrabold tabular-nums focus:border-[#1CB0F6] focus:outline-none max-md:min-h-11"
                    />
                    <span className="text-xs font-semibold text-slate-500">분</span>
                    <ChunkyButton
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={disabled}
                      onClick={() => handleUpdateDayBlocked(day.date, day.blockedMinutes + 30)}
                      className="px-2.5 py-1.5 max-md:min-h-11"
                    >
                      +30분
                    </ChunkyButton>
                    <ChunkyButton
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={disabled}
                      onClick={() => handleRemoveDay(day.date)}
                      className="px-2 py-1.5 text-rose-500 hover:bg-rose-50 hover:text-rose-600 max-md:min-h-11"
                    >
                      삭제
                    </ChunkyButton>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {onSubmit && (
        <ChunkyButton
          type="button"
          variant="primary"
          size="md"
          fullWidth
          disabled={disabled}
          onClick={onSubmit}
          className="max-md:min-h-11"
        >
          {submitLabel}
        </ChunkyButton>
      )}
    </StudyCard>
  );
}

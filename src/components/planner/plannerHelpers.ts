import type { AgentState } from '@/types/agent';
import type { DayBudget, Exam, LocalDate } from '@/lib/planner';
import {
  clampNonNegativeInteger,
  DEFAULT_EXAM_DEDUCTION_MINUTES,
  MAX_DAY_MINUTES,
  type PlannerCourseMeta,
  type PlannerUnitMeta,
} from './plannerUiTypes';

const MAX_PLANNING_HORIZON_DAYS = 180;
const DEFAULT_HORIZON_DAYS = 14;

export function isValidLocalDate(date: string): boolean {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const ms = Date.parse(`${date}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === date;
}

export function addDaysToLocalDate(baseDate: LocalDate, offsetDays: number): LocalDate {
  const ms = Date.parse(`${baseDate}T00:00:00Z`);
  if (!Number.isFinite(ms)) return baseDate;
  return new Date(ms + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

/**
 * 과목 목록의 시험일과 기존 저장된 exams 설정을 병합한다.
 * 사용자가 수정한 시험 당일 차감 시간(0분 해제 포함)은 보존한다.
 */
export function syncExamsWithCourses(
  courses: readonly AgentState[],
  existingExams: readonly Exam[]
): Exam[] {
  const byCourseId = new Map<string, Exam>();
  for (const exam of existingExams) {
    if (!byCourseId.has(exam.courseId)) {
      byCourseId.set(exam.courseId, exam);
    }
  }

  const nextExams: Exam[] = [];
  const usedIds = new Set<string>();

  for (const course of courses) {
    if (course.units.length === 0 || !isValidLocalDate(course.examDate)) continue;
    const prev = byCourseId.get(course.id);
    const id = prev?.id && !usedIds.has(prev.id) ? prev.id : `exam_${course.id}`;
    usedIds.add(id);
    nextExams.push({
      id,
      courseId: course.id,
      date: course.examDate,
      minutes: clampNonNegativeInteger(
        prev?.minutes ?? DEFAULT_EXAM_DEDUCTION_MINUTES,
        MAX_DAY_MINUTES
      ),
    });
  }

  return nextExams.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * startDate부터 가장 늦은 시험일까지 빠진 날짜가 없도록 DayBudget[]을 생성한다.
 * 기존 개인 일정(blockedMinutes, events)은 유지하고, 유효하지 않은 examId 링크는 정리한다.
 */
export function buildPlanningDays(
  startDate: LocalDate,
  courses: readonly AgentState[],
  configuredDays: readonly DayBudget[],
  dailyBaseMinutes: number,
  exams: readonly Exam[]
): DayBudget[] {
  const safeBase = clampNonNegativeInteger(dailyBaseMinutes, MAX_DAY_MINUTES);
  const examDateById = new Map<string, LocalDate>();
  for (const exam of exams) {
    examDateById.set(exam.id, exam.date);
  }

  const configuredByDate = new Map<LocalDate, DayBudget>();
  let endDate = addDaysToLocalDate(startDate, DEFAULT_HORIZON_DAYS);

  for (const course of courses) {
    if (course.units.length > 0 && isValidLocalDate(course.examDate) && course.examDate > endDate) {
      endDate = course.examDate;
    }
  }

  for (const day of configuredDays) {
    if (!isValidLocalDate(day.date)) continue;
    configuredByDate.set(day.date, day);
    if (day.date > endDate) {
      endDate = day.date;
    }
  }

  const startMs = Date.parse(`${startDate}T00:00:00Z`);
  const endMs = Date.parse(`${endDate}T00:00:00Z`);
  const rawSpan = Number.isFinite(startMs) && Number.isFinite(endMs)
    ? Math.max(0, Math.round((endMs - startMs) / 86_400_000))
    : DEFAULT_HORIZON_DAYS;
  const spanDays = Math.min(rawSpan, MAX_PLANNING_HORIZON_DAYS);

  const result: DayBudget[] = [];
  for (let i = 0; i <= spanDays; i++) {
    const date = addDaysToLocalDate(startDate, i);
    const prev = configuredByDate.get(date);
    const validEvents = prev?.events?.filter(
      (ev) => ev.examId === undefined || examDateById.get(ev.examId) === date
    );
    const entry: DayBudget = {
      date,
      baseMinutes: safeBase,
      blockedMinutes: clampNonNegativeInteger(prev?.blockedMinutes ?? 0, MAX_DAY_MINUTES),
    };
    if (validEvents && validEvents.length > 0) {
      entry.events = validEvents.map((ev) => ({
        minutes: clampNonNegativeInteger(ev.minutes, MAX_DAY_MINUTES),
        ...(ev.examId !== undefined ? { examId: ev.examId } : {}),
      }));
    }
    result.push(entry);
  }

  return result;
}

export function buildPlannerMetadata(courses: readonly AgentState[]): {
  courseMetas: PlannerCourseMeta[];
  unitMetas: PlannerUnitMeta[];
} {
  const courseMetas: PlannerCourseMeta[] = [];
  const unitMetas: PlannerUnitMeta[] = [];

  for (const course of courses) {
    courseMetas.push({
      id: course.id,
      title: course.subject.trim() || '제목 없는 과목',
      examDate: isValidLocalDate(course.examDate) ? course.examDate : undefined,
    });
    for (const unit of course.units) {
      unitMetas.push({
        courseId: course.id,
        unitId: unit.id,
        title: unit.title,
      });
    }
  }

  return { courseMetas, unitMetas };
}

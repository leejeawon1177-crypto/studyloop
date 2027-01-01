import type {
  buildPlanDiff,
  LocalDate,
  PlanDraft,
  PlannedMission,
  PlannerInput,
} from '@/lib/planner';

export interface PlannerCourseMeta {
  id: string;
  title: string;
  examDate?: LocalDate;
}

export interface PlannerUnitMeta {
  courseId: string;
  unitId: string;
  title: string;
}

export type PlanDiffResult = ReturnType<typeof buildPlanDiff>;
export type PlanAlternative = PlanDraft['alternatives'][number];
export type PlannerStrategy = NonNullable<PlannerInput['strategy']>;

export const DEFAULT_EXAM_DEDUCTION_MINUTES = 120;
export const SLOT_MINUTES = 30;
export const MAX_DAY_MINUTES = 24 * 60;

export const MISSION_KIND_META: Record<
  PlannedMission['kind'],
  { label: string; badgeClass: string }
> = {
  CONCEPT_STUDY: {
    label: '개념 학습',
    badgeClass: 'border-[#BEE8FF] bg-[#F0FAFF] text-[#1899D6]',
  },
  PRACTICE: {
    label: '문제 적용',
    badgeClass: 'border-[#DDD6FE] bg-[#F5F3FF] text-[#6D28D9]',
  },
  REVIEW: {
    label: '분산 복습',
    badgeClass: 'border-[#A5E870] bg-[#F3FFE8] text-[#3B8702]',
  },
  REMEDIATION: {
    label: '취약 보강',
    badgeClass: 'border-[#FFB2B2] bg-[#FFF0F0] text-[#EA2B2B]',
  },
};

export const MISSION_STATUS_META: Record<
  PlannedMission['status'],
  { label: string; badgeClass: string }
> = {
  PENDING: {
    label: '예정',
    badgeClass: 'border-slate-200 bg-slate-100 text-slate-600',
  },
  COMPLETED: {
    label: '완료 보존',
    badgeClass: 'border-[#A5E870] bg-[#D7FFB8] text-[#3B8702]',
  },
  MISSED: {
    label: '미이행',
    badgeClass: 'border-[#FFB2B2] bg-[#FFDFE0] text-[#EA2B2B]',
  },
  SKIPPED: {
    label: '건너뜀',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-700',
  },
};

export const STRATEGY_LABELS: Record<PlannerStrategy, string> = {
  BALANCED: '균형 배분',
  HIGH_PRIORITY_FOCUS: '핵심 단원 집중',
};

const WEEKDAYS_KO = ['일', '월', '화', '수', '목', '금', '토'] as const;

export function makeUnitCompositeKey(courseId: string, unitId: string): string {
  return JSON.stringify([courseId, unitId]);
}

export function clampNonNegativeInteger(value: number, max = MAX_DAY_MINUTES): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(max, Math.round(value)));
}

export function formatMinutes(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hours === 0) return `${mins}분`;
  if (mins === 0) return `${hours}시간`;
  return `${hours}시간 ${mins}분`;
}

export function formatSignedMinutes(deltaMinutes: number): string {
  const rounded = Math.round(deltaMinutes);
  if (rounded === 0) return '0분';
  const sign = rounded > 0 ? '+' : '-';
  return `${sign}${formatMinutes(Math.abs(rounded))}`;
}

export function formatLocalDate(date: LocalDate): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return date;
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return date;
  const weekday = WEEKDAYS_KO[parsed.getUTCDay()];
  return `${date} (${weekday})`;
}

export function formatSeoulTimestamp(iso: string | null): string {
  if (!iso) return '완료 시각 미기록';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(parsed);
}

export function buildCourseNameMap(courses?: readonly PlannerCourseMeta[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const course of courses ?? []) {
    map.set(course.id, course.title.trim() || '제목 없는 과목');
  }
  return map;
}

export function buildUnitTitleMap(units?: readonly PlannerUnitMeta[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const unit of units ?? []) {
    map.set(makeUnitCompositeKey(unit.courseId, unit.unitId), unit.title.trim() || unit.unitId);
  }
  return map;
}

export function resolveCourseUnitLabel(
  courseId: string,
  unitId: string,
  courseMap: Map<string, string>,
  unitMap: Map<string, string>
): { courseName: string; unitTitle: string } {
  return {
    courseName: courseMap.get(courseId) ?? courseId,
    unitTitle: unitMap.get(makeUnitCompositeKey(courseId, unitId)) ?? unitId,
  };
}

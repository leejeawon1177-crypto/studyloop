import type { AgentState, DailyTask, Intensity, UnitItem } from '../types/agent';
import type { ActivePlan, DayBudget, LocalDate, PlannedMission, PlanningUnit } from './planner';

// 기존 AgentState도 그대로 전달 가능하다. 시간 수정은 과목 안의 단원에만 적용한다.
type Course = Pick<AgentState, 'id' | 'examDate' | 'plan'> & {
  units: readonly (UnitItem & { estimatedMinutes?: number })[];
};

const intensityByKind: Record<PlannedMission['kind'], Intensity> = {
  CONCEPT_STUDY: '보통',
  PRACTICE: '보통',
  REVIEW: '복습',
  REMEDIATION: '집중',
};

function nonNegativeInteger(value: number, name: string): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${name}은 음수가 아닌 정수여야 합니다.`);
  }
  return value;
}

function dayNumber(date: LocalDate): number {
  const time = Date.parse(date + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(time) ||
      new Date(time).toISOString().slice(0, 10) !== date) {
    throw new RangeError('유효한 YYYY-MM-DD 날짜가 필요합니다.');
  }
  return time / 86_400_000;
}

function indexById<T extends { id: string }>(items: readonly T[]): Map<string, T> {
  const index = new Map<string, T>();
  for (const item of items) {
    if (typeof item.id !== 'string' || !item.id.trim() || index.has(item.id)) {
      throw new Error('빈 ID 또는 중복 ID가 있습니다.');
    }
    index.set(item.id, item);
  }
  return index;
}

function approvedMissions(plan: ActivePlan) {
  // approvePlan의 반환값은 version만 제공하고, 저장본에는 status도 있을 수 있다.
  if (!Number.isSafeInteger(plan.version) || plan.version < 1 ||
      ('status' in plan && plan.status !== 'ACTIVE')) {
    throw new Error('승인된 활성 계획이 필요합니다.');
  }
  const missions = indexById(plan.missions);
  for (const m of missions.values()) {
    if (!['PENDING', 'COMPLETED', 'MISSED', 'SKIPPED'].includes(m.status) ||
        !Object.hasOwn(intensityByKind, m.kind)) {
      throw new Error('미션 상태 또는 종류가 유효하지 않습니다.');
    }
  }
  return missions;
}

/** 하루 시간 입력을 가장 가까운 분으로 변환한다. 30분 슬롯 처리는 엔진에서 한다. */
export function hoursToMinutes(hours: number): number {
  if (!Number.isFinite(hours) || hours < 0 || hours > 24) {
    throw new RangeError('하루 시간은 0~24시간이어야 합니다.');
  }
  return Math.round(hours * 60);
}

/** study_settings.daily_base_minutes를 그대로 사용한다. 과목별 dailyHours는 합산하지 않는다. */
export function toDayBudgets(
  dailyBaseMinutes: number,
  days: readonly Omit<DayBudget, 'baseMinutes'>[],
): DayBudget[] {
  nonNegativeInteger(dailyBaseMinutes, '하루 시간');
  if (dailyBaseMinutes > 1440) throw new RangeError('하루는 1440분을 넘을 수 없습니다.');
  const dates = new Set<LocalDate>();
  return days.map(({ date, blockedMinutes, events }) => {
    dayNumber(date);
    if (dates.has(date)) throw new Error('날짜가 중복됩니다.');
    dates.add(date);
    nonNegativeInteger(blockedMinutes, '개인 일정 시간');
    const budget: DayBudget = { date, baseMinutes: dailyBaseMinutes, blockedMinutes };
    if (events) {
      budget.events = events.map(event => {
        nonNegativeInteger(event.minutes, '개별 일정 시간');
        return { ...event };
      });
    }
    return budget;
  });
}

/**
 * 원래 과목 계획과 승인본의 완료 이력을 합친다. 표시용 DailyTask[]를 원본에 덮어쓰지 않는다.
 * 이전 계획에는 실제 완료일이 없으므로 단원별 누계만 전달하고 날짜별 차감은 엔진에 맡긴다.
 */
export function toPlanningUnits(
  courses: readonly Course[],
  currentPlan: ActivePlan | null = null,
): PlanningUnit[] {
  const active = currentPlan ? approvedMissions(currentPlan) : new Map<string, PlannedMission>();
  const totals = new Map<string, Map<string, number>>();
  function addCompleted(courseId: string, unitId: string, minutes: number) {
    const byUnit = totals.get(courseId) ?? new Map<string, number>();
    const sum = (byUnit.get(unitId) ?? 0) + nonNegativeInteger(minutes, '완료 시간');
    byUnit.set(unitId, nonNegativeInteger(sum, '완료 시간 합계'));
    totals.set(courseId, byUnit);
  }
  for (const m of active.values()) {
    if (m.status === 'COMPLETED') addCompleted(m.courseId, m.unitId, m.estimatedMinutes);
  }

  const units: PlanningUnit[] = [];
  for (const course of indexById(courses).values()) {
    if (!course.units.length) continue;
    dayNumber(course.examDate);
    for (const task of indexById(course.plan).values()) {
      if (!task.completed) continue;
      const match = active.get(task.id);
      if (match?.courseId === course.id && match.unitId === task.unitId) continue;
      addCompleted(course.id, task.unitId, task.estimatedMinutes);
    }
    for (const unit of indexById(course.units).values()) {
      nonNegativeInteger(unit.attempts, '응시 횟수');
      if (unit.attempts > 0 && (!Number.isFinite(unit.mastery) || unit.mastery < 0 || unit.mastery > 100)) {
        throw new RangeError('숙달도는 0~100이어야 합니다.');
      }
      units.push({
        courseId: course.id,
        unitId: unit.id,
        title: unit.title,
        examDate: course.examDate,
        importance: unit.importance,
        difficulty: unit.difficulty,
        mastery: unit.attempts === 0 ? null : unit.mastery,
        estimatedMinutes: nonNegativeInteger(unit.estimatedMinutes ?? 120, '예상 시간'),
        completedMinutes: totals.get(course.id)?.get(unit.id) ?? 0,
      });
    }
  }
  return units;
}

/**
 * 승인된 계획의 표시용 사본이다. today는 seoulDate(조회 시각)로 전달한다.
 * 기존 화면이 미완료로 재집계하지 않도록 MISSED와 SKIPPED는 승인본에만 남긴다.
 */
export function toDailyTasksByCourse(
  courses: readonly Pick<Course, 'id' | 'units'>[],
  plan: ActivePlan,
  today: LocalDate,
): Map<string, DailyTask[]> {
  const reference = dayNumber(today);
  const result = new Map<string, DailyTask[]>();
  const units = new Map<string, Map<string, UnitItem>>();
  for (const course of indexById(courses).values()) {
    units.set(course.id, indexById(course.units));
    result.set(course.id, []);
  }

  for (const m of approvedMissions(plan).values()) {
    if (m.status === 'MISSED' || m.status === 'SKIPPED') continue;
    const tasks = result.get(m.courseId);
    const unitTitle = units.get(m.courseId)?.get(m.unitId)?.title;
    if (!tasks || unitTitle === undefined) throw new Error('미션의 과목 또는 단원을 찾을 수 없습니다.');
    const dayOffset = dayNumber(m.scheduledDate) - reference;
    tasks.push({
      id: m.id,
      dayOffset,
      dateLabel: dayOffset === 0 ? `${m.scheduledDate} (오늘)` : m.scheduledDate,
      unitId: m.unitId,
      unitTitle,
      intensity: intensityByKind[m.kind],
      mission: m.mission,
      estimatedMinutes: nonNegativeInteger(m.estimatedMinutes, '미션 시간'),
      completed: m.status === 'COMPLETED',
    });
  }
  for (const tasks of result.values()) tasks.sort((a, b) => a.dayOffset - b.dayOffset);
  return result;
}

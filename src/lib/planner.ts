// HY-StudyLoop planner.js의 배정 규칙. 호출자가 날짜와 ID를 제공하며 저장이나 외부 호출은 하지 않는다.
import type { Level3 } from '../types/agent';

export type LocalDate = string; // Asia/Seoul 달력의 YYYY-MM-DD
type Strategy = 'BALANCED' | 'HIGH_PRIORITY_FOCUS';
type UnitRef = { courseId: string; unitId: string };

export interface PlanningUnit extends UnitRef {
  title: string;
  examDate: LocalDate;
  importance: Level3;
  difficulty: Level3;
  mastery: number | null;
  estimatedMinutes?: number;
  /** 현재 계획의 완료 미션까지 포함한 누계. 같은 완료 기록을 두 번 더하지 않는다. */
  completedMinutes?: number;
  confidence?: 'UNASSESSED' | 'INSUFFICIENT_DATA' | 'PROVISIONAL' | 'CONFIRMED';
  weakConceptCount?: number;
  creditWeight?: number;
  /** 근거가 확인된 출제 경향에만 지정한다. */
  tendencyBoost?: number;
  prerequisiteUnitIds?: readonly string[]; // 같은 과목 안에서만 참조
}

export interface Exam {
  id: string;
  courseId: string;
  date: LocalDate;
  minutes?: number;
}

export interface DayBudget {
  date: LocalDate;
  baseMinutes: number;
  /** 아래 개별 일정 및 시험을 제외한 개인 일정 합계 */
  blockedMinutes: number;
  events?: readonly { minutes: number; examId?: string }[];
}

export interface PlannedMission extends UnitRef {
  id: string;
  scheduledDate: LocalDate;
  mission: string;
  estimatedMinutes: number;
  kind: 'CONCEPT_STUDY' | 'PRACTICE' | 'REVIEW' | 'REMEDIATION';
  status: 'PENDING' | 'COMPLETED' | 'MISSED' | 'SKIPPED';
  completedAt: string | null; // 시간대를 포함한 ISO 시각. 이력이 없으면 예정일을 사용한다.
}

export interface ActivePlan {
  version: number;
  missions: readonly PlannedMission[];
}

export interface PlannerInput {
  id: string;
  startDate: LocalDate;
  units: readonly PlanningUnit[];
  days: readonly DayBudget[];
  /** 명시하지 않은 과목·시험일 조합은 단원 수와 무관하게 한 건으로 추론한다. */
  exams?: readonly Exam[];
  currentPlan?: ActivePlan | null;
  strategy?: Strategy;
  maxMinutesPerUnitPerDay?: number;
}

export interface ScheduledDay extends DayBudget {
  personalMinutes: number;
  examMinutes: number;
  completedMinutes: number;
  availableMinutes: number;
  slotMinutes: number;
}

interface UnitAllocation extends UnitRef {
  priority: number;
  requiredMinutes: number;
  allocatedMinutes: number;
  deficitMinutes: number;
}

export interface PlanDraft {
  id: string;
  baseVersion: number | null;
  startDate: LocalDate;
  days: ScheduledDay[];
  /** 이전 완료 이력과 새 미션. 배정량과 부족량은 남은 공부만 집계한다. */
  missions: PlannedMission[];
  units: UnitAllocation[];
  requiredMinutes: number;
  allocatedMinutes: number;
  deficitMinutes: number;
  alternatives: (
    | { kind: 'HIGH_PRIORITY_FOCUS'; units: UnitRef[] }
    | { kind: 'INCREASE_BUDGET'; extraMinutesPerDay: number; dates: LocalDate[] }
    | { kind: 'TRIM_SCOPE'; units: UnitRef[] }
  )[];
}

const SLOT = 30;
const DAY = 24 * 60;
const DEFAULT_EXAM_MINUTES = 120;
const LEVEL = { 상: 5, 중: 3, 하: 1 } as const;
const seoul = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function seoulDate(instant: Date): LocalDate {
  return seoul.format(instant);
}

function dateNumber(date: LocalDate): number {
  const ms = Date.parse(date + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(ms) ||
      new Date(ms).toISOString().slice(0, 10) !== date) {
    throw new RangeError('유효한 YYYY-MM-DD 날짜가 필요합니다.');
  }
  return ms / 86_400_000;
}

function completedOn(mission: PlannedMission) {
  const { scheduledDate, completedAt } = mission;
  dateNumber(scheduledDate);
  if (completedAt === null) return scheduledDate;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(completedAt)) {
    throw new RangeError('완료 시각에는 시간대가 필요합니다.');
  }
  dateNumber(completedAt.slice(0, 10));
  return seoulDate(new Date(completedAt));
}

function checkId(id: string) {
  if (typeof id !== 'string' || !id.trim()) throw new TypeError('빈 ID는 사용할 수 없습니다.');
}

function unitKey({ courseId, unitId }: UnitRef) {
  checkId(courseId);
  checkId(unitId);
  return JSON.stringify([courseId, unitId]);
}

function integer(n: number, max = Number.MAX_SAFE_INTEGER) {
  if (!Number.isSafeInteger(n) || n < 0 || n > max) {
    throw new RangeError('허용 범위 안의 음수가 아닌 정수가 필요합니다.');
  }
  return n;
}

function add(totals: Map<string, number>, key: string, amount: number) {
  totals.set(key, integer((totals.get(key) ?? 0) + integer(amount)));
}

function roundSlots(minutes: number) {
  return integer(Math.ceil(minutes / SLOT) * SLOT);
}

export function computeUnitPriorityWeight(unit: PlanningUnit, startDate: LocalDate) {
  const daysLeft = Math.max(1, dateNumber(unit.examDate) - dateNumber(startDate));
  const { mastery, creditWeight = 3, tendencyBoost = 1, weakConceptCount = 0 } = unit;
  const imp = LEVEL[unit.importance];
  const diff = LEVEL[unit.difficulty];
  if (!Number.isFinite(imp) || !Number.isFinite(diff) ||
      (mastery !== null && (!Number.isFinite(mastery) || mastery < 0 || mastery > 100)) ||
      !Number.isFinite(creditWeight) || !Number.isFinite(tendencyBoost)) {
    throw new RangeError('중요도, 난이도, 숙달도 또는 가중치가 유효하지 않습니다.');
  }
  const gap = Math.max(0.35, 1.25 - 0.85 * ((mastery ?? 40) / 100));
  const credit = 0.85 + 0.05 * Math.max(1, Math.min(6, creditWeight));
  const weakness = 1 + Math.min(0.35, 0.12 * integer(weakConceptCount));
  const tendency = Math.max(1, Math.min(1.4, tendencyBoost));
  const weight = imp * (0.6 + 0.4 * diff / 5) * gap * tendency * (1 + 2 / daysLeft) * weakness * credit;
  return Math.round(weight * 1000) / 1000;
}

function requiredMinutes(unit: PlanningUnit, recorded: number) {
  const estimate = integer(unit.estimatedMinutes ?? 120);
  const done = Math.max(recorded, integer(unit.completedMinutes ?? 0));
  if (done >= estimate) return 0;
  const reliable = unit.confidence === 'PROVISIONAL' || unit.confidence === 'CONFIRMED';
  const score = unit.mastery;
  const factor = score !== null && score < 70 ? 130 : score !== null && score >= 85 && reliable ? 65 : 100;
  // 분수 단위 보정은 정수 비율로 한 번만 계산하고 잔량을 슬롯으로 올린다.
  return roundSlots(Math.max(0, Math.ceil(integer(estimate * factor) / 100) - done));
}

const examKey = (courseId: string, date: LocalDate) => JSON.stringify([courseId, date]);

function calendar(input: PlannerInput, completed: Map<string, number>) {
  const exams = new Map<string, Exam>();
  const examDays = new Set<string>();
  const deductions = new Map<string, number>();
  for (const exam of input.exams ?? []) {
    checkId(exam.id);
    checkId(exam.courseId);
    dateNumber(exam.date);
    if (exams.has(exam.id)) throw new Error('시험 ID가 중복됩니다.');
    exams.set(exam.id, exam);
    examDays.add(examKey(exam.courseId, exam.date));
    add(deductions, exam.date, integer(exam.minutes ?? DEFAULT_EXAM_MINUTES, DAY));
  }
  for (const unit of input.units) {
    const key = examKey(unit.courseId, unit.examDate);
    if (examDays.has(key)) continue;
    examDays.add(key);
    add(deductions, unit.examDate, DEFAULT_EXAM_MINUTES);
  }

  const seen = new Set<LocalDate>();
  const days = input.days.map((day): ScheduledDay => {
    dateNumber(day.date);
    if (seen.has(day.date)) throw new Error('같은 날짜의 시간 예산이 중복됩니다.');
    seen.add(day.date);
    const base = integer(day.baseMinutes, DAY);
    let blocked = integer(day.blockedMinutes);
    for (const event of day.events ?? []) {
      integer(event.minutes, DAY);
      if (event.examId === undefined) {
        blocked = integer(blocked + event.minutes);
      } else if (exams.get(event.examId)?.date !== day.date) {
        throw new Error('개인 일정의 시험 ID 또는 날짜가 일치하지 않습니다.');
      }
      // 연결된 일정은 시험의 복제본이다. 0분 설정을 포함해 시험 원본만 차감한다.
    }
    const examMinutes = deductions.get(day.date) ?? 0;
    const completedMinutes = completed.get(day.date) ?? 0;
    const availableMinutes = Math.max(0, base - blocked - examMinutes - completedMinutes);
    return {
      ...day, personalMinutes: blocked, examMinutes, completedMinutes, availableMinutes,
      slotMinutes: Math.floor(availableMinutes / SLOT) * SLOT,
    };
  }).filter(day => day.date >= input.startDate).sort((a, b) => a.date.localeCompare(b.date));
  return { days, examDays };
}

interface Edge {
  to: number;
  reverse: number;
  capacity: number;
  cost: number;
}

/** 남은 경로가 없을 때까지 최단 비용 경로로 증강한다. 역방향 간선으로 앞선 배정도 바꿀 수 있다. */
function maxFlow(graph: Edge[][], source: number, sink: number) {
  while (true) {
    const distance = Array<number>(graph.length).fill(Infinity);
    const previous = Array<Edge | undefined>(graph.length);
    const queued = Array<boolean>(graph.length).fill(false);
    const queue = [source];
    distance[source] = 0;
    queued[source] = true;

    for (let i = 0; i < queue.length; i++) {
      const from = queue[i];
      queued[from] = false;
      for (const edge of graph[from]) {
        const next = distance[from] + edge.cost;
        if (!edge.capacity || next >= distance[edge.to]) continue;
        distance[edge.to] = next;
        previous[edge.to] = edge;
        if (!queued[edge.to]) {
          queue.push(edge.to);
          queued[edge.to] = true;
        }
      }
    }
    if (!previous[sink]) return;

    let flow = Infinity;
    const path: Edge[] = [];
    for (let v = sink; v !== source;) {
      const edge = previous[v]!;
      path.push(edge);
      flow = Math.min(flow, edge.capacity);
      v = graph[v][edge.reverse].to;
    }
    for (const edge of path) {
      edge.capacity -= flow;
      graph[edge.to][edge.reverse].capacity += flow;
    }
  }
}

function solveSlots(
  units: readonly PlanningUnit[],
  allocations: UnitAllocation[],
  days: ScheduledDay[],
  examDays: Set<string>,
  prerequisites: Map<string, number>,
  byUnitDay: Map<string, number>,
  dailyLimit: number,
) {
  // 시작 → 단원 → 날짜 → 종료. 용량 단위는 슬롯, 비용은 정수로 스케일한 음의 선호도다.
  const source = 0;
  const firstDay = 1 + units.length;
  const sink = firstDay + days.length;
  const graph: Edge[][] = Array.from({ length: sink + 1 }, () => []);
  function connect(from: number, to: number, capacity: number, cost = 0) {
    const flow = { to: from, reverse: graph[from].length, capacity: 0, cost: -cost };
    graph[from].push({ to, reverse: graph[to].length, capacity, cost });
    graph[to].push(flow);
    return flow; // 역방향 잔여 용량이 최종 배정량이다.
  }
  days.forEach((day, i) => connect(firstDay + i, sink, day.slotMinutes / SLOT));
  const dayNumbers = days.map(day => dateNumber(day.date));
  const links = units.map((unit, i) => {
    const { requiredMinutes, priority } = allocations[i];
    const key = unitKey(unit);
    const bonus = 0.08 * (prerequisites.get(key) ?? 0);
    const edges: { day: ScheduledDay; flow: Edge; cap: number }[] = [];
    if (!requiredMinutes) return edges;
    const deadline = dateNumber(unit.examDate);
    connect(source, 1 + i, requiredMinutes / SLOT);
    days.forEach((day, j) => {
      if (day.date >= unit.examDate || examDays.has(examKey(unit.courseId, day.date))) return;
      const used = byUnitDay.get(key + day.date) ?? 0;
      const cap = Math.floor((dailyLimit - used) / SLOT);
      if (cap <= 0) return;
      const progress = j / Math.max(1, days.length - 1);
      const nearExam = deadline - dayNumbers[j] <= 2;
      const preference = 1 - 0.04 * progress + bonus * (1 - progress) + (nearExam ? 0.05 : 0);
      const flow = connect(1 + i, firstDay + j, cap, -Math.round(priority * preference * 10000));
      edges.push({ day, flow, cap });
    });
    return edges;
  });
  maxFlow(graph, source, sink);
  return links;
}

const kindNames = {
  CONCEPT_STUDY: '개념 학습', PRACTICE: '문제 적용', REVIEW: '분산 복습', REMEDIATION: '취약 보강',
};

function planAlternatives(
  allocations: UnitAllocation[], deficit: number, expandable: Map<ScheduledDay, number>,
): PlanDraft['alternatives'] {
  if (!deficit) return [];
  const ranked = allocations.filter(a => a.requiredMinutes > 0).sort((a, b) => b.priority - a.priority);
  const ref = ({ courseId, unitId }: UnitRef) => ({ courseId, unitId });
  const alternatives: PlanDraft['alternatives'] = [
    { kind: 'HIGH_PRIORITY_FOCUS', units: ranked.slice(0, 3).map(ref) },
    { kind: 'TRIM_SCOPE', units: ranked.slice(-2).reverse().map(ref) },
  ];
  // 같은 증액이 필요한 날짜를 묶는다. 기존 예산의 30분 미만 잔여분도 사용한다.
  const increases = new Map<number, LocalDate[]>();
  for (const [day, minutes] of expandable) {
    const spent = day.personalMinutes + day.examMinutes + day.completedMinutes;
    const extra = spent + day.slotMinutes + minutes - day.baseMinutes;
    const dates = increases.get(extra) ?? [];
    dates.push(day.date);
    increases.set(extra, dates);
  }
  for (const [extraMinutesPerDay, dates] of increases) {
    alternatives.push({ kind: 'INCREASE_BUDGET', dates: dates.sort(), extraMinutesPerDay });
  }
  return alternatives;
}

/** 기준일 이전의 예산은 무시한다. 시험 기한이 지났거나 날짜가 부족한 잔량은 부족분으로 남긴다. */
export function optimizeStudyPlan(input: PlannerInput): PlanDraft {
  const { units, startDate, currentPlan, id, strategy = 'BALANCED' } = input;
  checkId(id);
  dateNumber(startDate);
  if (currentPlan) integer(currentPlan.version);
  if (strategy !== 'BALANCED' && strategy !== 'HIGH_PRIORITY_FOCUS') {
    throw new RangeError('지원하지 않는 배정 전략입니다.');
  }
  const dailyLimit = integer(input.maxMinutesPerUnitPerDay ?? 120, DAY);
  checkMissionIds(currentPlan?.missions ?? []);
  const completed = currentPlan?.missions.filter(m => m.status === 'COMPLETED') ?? [];
  const byDay = new Map<string, number>();
  const byUnit = new Map<string, number>();
  const byUnitDay = new Map<string, number>();
  for (const m of completed) {
    const date = completedOn(m);
    add(byDay, date, m.estimatedMinutes);
    add(byUnit, unitKey(m), m.estimatedMinutes);
    add(byUnitDay, unitKey(m) + date, m.estimatedMinutes);
  }

  const { days, examDays } = calendar(input, byDay);
  const prerequisites = new Map<string, number>();
  const seen = new Set<string>();
  const allocations = units.map((u): UnitAllocation => {
    const key = unitKey(u);
    if (seen.has(key)) throw new Error('과목 내 단원 ID가 중복됩니다.');
    seen.add(key);
    for (const unitId of new Set(u.prerequisiteUnitIds)) {
      if (unitId !== u.unitId) add(prerequisites, unitKey({ courseId: u.courseId, unitId }), 1);
    }
    const weight = computeUnitPriorityWeight(u, startDate);
    const priority = strategy === 'HIGH_PRIORITY_FOCUS' ? Math.round(weight ** 1.35 * 1000) / 1000 : weight;
    const required = requiredMinutes(u, byUnit.get(key) ?? 0);
    return {
      courseId: u.courseId, unitId: u.unitId, priority,
      requiredMinutes: required, allocatedMinutes: 0, deficitMinutes: required,
    };
  });

  const links = solveSlots(units, allocations, days, examDays, prerequisites, byUnitDay, dailyLimit);
  const missions = completed.map(m => ({ ...m }));
  const expandable = new Map<ScheduledDay, number>();
  const priorities = new Map<string, number>();
  for (const [i, unit] of units.entries()) {
    const result = allocations[i];
    priorities.set(unitKey(unit), result.priority);
    const assigned = links[i].filter(link => link.flow.capacity > 0);
    const weak = (unit.mastery !== null && unit.mastery < 70) || (unit.weakConceptCount ?? 0) > 0;
    assigned.forEach(({ day, flow }, index) => {
      const minutes = flow.capacity * SLOT;
      const kind = index === 0 ? (weak ? 'REMEDIATION' : 'CONCEPT_STUDY')
        : index === assigned.length - 1 ? 'REVIEW' : 'PRACTICE';
      missions.push({
        id: JSON.stringify([id, currentPlan?.version ?? null, unit.courseId, unit.unitId, day.date]),
        courseId: unit.courseId, unitId: unit.unitId, scheduledDate: day.date,
        mission: `[${kindNames[kind]}] ${unit.title}`, kind,
        estimatedMinutes: minutes, status: 'PENDING', completedAt: null,
      });
      result.allocatedMinutes += minutes;
      result.deficitMinutes -= minutes;
    });
    // 기한 안에서 채울 수 있는 잔량만 한 번씩 제안한다. 하루 24시간과 단원별 상한을 지킨다.
    let remaining = result.deficitMinutes;
    for (const { day, flow, cap } of links[i]) {
      if (!remaining) break;
      const spent = day.personalMinutes + day.examMinutes + day.completedMinutes;
      const added = expandable.get(day) ?? 0;
      const room = Math.floor((DAY - spent) / SLOT) * SLOT - day.slotMinutes - added;
      const extra = Math.min(remaining, room, (cap - flow.capacity) * SLOT);
      if (extra <= 0) continue;
      expandable.set(day, added + extra);
      remaining -= extra;
    }
  }
  checkMissionIds(missions);
  missions.sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate) ||
    (priorities.get(unitKey(b)) ?? 0) - (priorities.get(unitKey(a)) ?? 0));
  const required = integer(allocations.reduce((sum, a) => sum + a.requiredMinutes, 0));
  const allocated = allocations.reduce((sum, a) => sum + a.allocatedMinutes, 0);
  const deficit = required - allocated;
  return {
    id, startDate, baseVersion: currentPlan?.version ?? null, days, missions, units: allocations,
    requiredMinutes: required, allocatedMinutes: allocated, deficitMinutes: deficit,
    alternatives: planAlternatives(allocations, deficit, expandable),
  };
}

function checkMissionIds(missions: readonly PlannedMission[]) {
  const seen = new Set<string>();
  for (const m of missions) {
    checkId(m.id);
    if (seen.has(m.id)) throw new Error('미션 ID가 중복됩니다.');
    seen.add(m.id);
  }
}

function completionKey(m: PlannedMission) {
  return JSON.stringify([m.id, m.courseId, m.unitId, m.scheduledDate, m.estimatedMinutes, m.completedAt]);
}

export function buildPlanDiff(before: readonly PlannedMission[], after: readonly PlannedMission[]) {
  checkMissionIds(before);
  checkMissionIds(after);
  const retained = new Set(after.filter(m => m.status === 'COMPLETED').map(completionKey));
  const completed = before.filter(m => m.status === 'COMPLETED' && retained.has(completionKey(m)));
  const beforePending = before.filter(m => m.status === 'PENDING');
  const afterPending = after.filter(m => m.status === 'PENDING');
  const days = new Map<LocalDate, number>();
  const changes = new Map<string, UnitRef & { beforeMinutes: number; afterMinutes: number }>();
  function collect(m: PlannedMission, field: 'beforeMinutes' | 'afterMinutes') {
    const key = unitKey(m);
    const row = changes.get(key) ?? { courseId: m.courseId, unitId: m.unitId, beforeMinutes: 0, afterMinutes: 0 };
    row[field] = integer(row[field] + integer(m.estimatedMinutes));
    changes.set(key, row);
    const delta = field === 'beforeMinutes' ? -m.estimatedMinutes : m.estimatedMinutes;
    days.set(m.scheduledDate, (days.get(m.scheduledDate) ?? 0) + delta);
  }
  beforePending.forEach(m => collect(m, 'beforeMinutes'));
  afterPending.forEach(m => collect(m, 'afterMinutes'));
  return {
    preservedCompletedCount: completed.length,
    preservedCompletedMinutes: completed.reduce((n, m) => integer(n + integer(m.estimatedMinutes)), 0),
    beforePending,
    afterPending,
    dayChanges: [...days].filter(([, delta]) => delta !== 0)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, deltaMinutes]) => ({ date, deltaMinutes })),
    unitChanges: [...changes.values()]
      .filter(row => row.beforeMinutes !== row.afterMinutes)
      .map(row => ({ ...row, deltaMinutes: row.afterMinutes - row.beforeMinutes })),
  };
}

// 버전 갱신 없이 완료 상태만 바뀐 경우도 초안을 다시 계산해야 한다.
function completionSnapshot(missions: readonly PlannedMission[]) {
  return missions.filter(m => m.status === 'COMPLETED')
    .map(completionKey)
    .sort();
}

/** 호출 시점의 최신 계획을 넘긴다. 저장 단계에서는 버전 비교와 저장을 한 트랜잭션에서 처리해야 한다. */
export function approvePlan(draft: PlanDraft, current: ActivePlan | null) {
  if (draft.baseVersion !== (current?.version ?? null)) {
    throw new Error('기준 버전이 변경되었습니다. 계획을 다시 계산하세요.');
  }
  const latest = current?.missions ?? [];
  checkMissionIds(latest);
  checkMissionIds(draft.missions);
  const recorded = completionSnapshot(latest);
  const preserved = completionSnapshot(draft.missions);
  if (recorded.length !== preserved.length || recorded.some((item, i) => item !== preserved[i])) {
    throw new Error('완료 기록이 변경되었습니다. 계획을 다시 계산하세요.');
  }
  return { ...draft, missions: draft.missions.map(m => ({ ...m })), version: integer((current?.version ?? 0) + 1) };
}

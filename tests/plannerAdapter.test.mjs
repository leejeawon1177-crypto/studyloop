// Node 24: node --test tests/plannerAdapter.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { approvePlan, optimizeStudyPlan, seoulDate } from '../src/lib/planner.ts';
import {
  hoursToMinutes, toDayBudgets, toDailyTasksByCourse, toPlanningUnits,
} from '../src/lib/plannerAdapter.ts';

const today = '2028-02-29';
const day = { date: today, blockedMinutes: 0 };

function course(id, dailyHours = 2) {
  return {
    id, subject: id, examDate: '2028-03-02', dailyHours,
    units: [{
      id: 'u1', title: id + ' 단원', importance: '중', difficulty: '상',
      mastery: 0, attempts: 0, correct: 0, keyConcepts: [],
    }],
    plan: [],
  };
}

function mission(id, courseId, options = {}) {
  return {
    id, courseId, unitId: 'u1', scheduledDate: today, mission: '개념 정리',
    estimatedMinutes: 30, kind: 'CONCEPT_STUDY', status: 'PENDING', completedAt: null,
    ...options,
  };
}

test('미응시와 응시 후 0점을 구분하고 과목이 다른 동일 단원 ID를 유지한다', () => {
  const a = course('A');
  const b = course('B');
  a.units[0].mastery = 90;
  b.units[0].attempts = 1;
  b.units[0].estimatedMinutes = 75;
  const original = structuredClone([a, b]);
  const units = toPlanningUnits([a, b]);
  assert.deepEqual(units[0], {
    courseId: 'A', unitId: 'u1', title: 'A 단원', importance: '중', difficulty: '상',
    mastery: null, examDate: '2028-03-02', estimatedMinutes: 120, completedMinutes: 0,
  });
  assert.equal(units[1].courseId, 'B');
  assert.equal(units[1].mastery, 0);
  assert.equal(units[1].estimatedMinutes, 75);
  assert.deepEqual([a, b], original);
});

test('빈 목록과 단원이 없는 과목을 허용하고 기존 과목의 완료분만 단원별로 더한다', () => {
  const a = course('A');
  const b = course('B');
  const old = { id: '1', unitId: 'u1', estimatedMinutes: 35, completed: true };
  a.plan = [old, { ...old, id: '2', estimatedMinutes: 15 }, { ...old, id: '3', completed: false }];
  b.plan = [{ ...old, estimatedMinutes: 65 }];
  assert.deepEqual(toPlanningUnits([]), []);
  assert.deepEqual(toPlanningUnits([a, b, { ...course('C'), units: [] }])
    .map(u => u.completedMinutes), [50, 65]);
});

test('시간을 분으로 한 번만 환산하고 30분 내림은 엔진에서만 한다', () => {
  assert.deepEqual([0, 0.75, 1.5, 2.25, 24].map(hoursToMinutes), [0, 45, 90, 135, 1440]);
  const days = toDayBudgets(hoursToMinutes(0.75), [day]);
  assert.equal(days[0].baseMinutes, 45);
  const p = optimizeStudyPlan({ id: 'plan', startDate: today, days, units: toPlanningUnits([course('A')]) });
  assert.equal(p.allocatedMinutes, 30);
  assert.equal(toDayBudgets(0, [day])[0].baseMinutes, 0);
});

test('과목별 dailyHours와 무관하게 공통 분 예산을 적용하며 연결된 시험은 한 번만 차감한다', () => {
  const courses = [course('A', 2), course('B', 3)];
  const units = toPlanningUnits(courses);
  const exam = { id: 'e1', courseId: 'C', date: today, minutes: 60 };
  const input = [{ ...day, events: [{ examId: 'e1', minutes: 120 }, { minutes: 30 }] }];
  const days = toDayBudgets(180, input);
  const result = optimizeStudyPlan({ id: 'p', startDate: today, units, days, exams: [exam] });
  assert.equal(result.days[0].availableMinutes, 90);
  assert.equal(result.allocatedMinutes, 90);
  assert.notEqual(days[0].events[0], input[0].events[0]);
  courses[0].dailyHours = 10;
  assert.deepEqual(toPlanningUnits(courses), units);
});

test('실제 엔진 초안은 거부하고 승인본을 과목별로 분리한다', () => {
  const courses = [course('A'), course('B'), { ...course('C'), units: [] }];
  for (const c of courses) if (c.units.length) c.units[0].estimatedMinutes = 60;
  const draft = optimizeStudyPlan({
    id: 'p', startDate: today, units: toPlanningUnits(courses),
    days: toDayBudgets(180, [{ ...day, blockedMinutes: 60 }]),
  });
  assert.throws(() => toDailyTasksByCourse(courses, draft, today), /승인/);
  const active = approvePlan(draft, null);
  const views = toDailyTasksByCourse(courses, active, today);
  for (const id of ['A', 'B']) {
    assert.equal(views.get(id).length, 1);
    assert.equal(views.get(id)[0].unitTitle, id + ' 단원');
    assert.equal(views.get(id)[0].estimatedMinutes, 60);
    assert.equal(views.get(id)[0].id, active.missions.find(m => m.courseId === id).id);
  }
  assert.deepEqual(views.get('C'), []);
});

test('한국 자정·윤일·연말 기준의 상대 날짜를 재계산하고 원본 순서를 보존한다', () => {
  const courses = [course('A')];
  const plan = { version: 2, missions: [
    mission('m3', 'A', { scheduledDate: '2028-03-01' }),
    mission('m1', 'A', { scheduledDate: '2028-02-28' }),
    mission('m2', 'A', { status: 'COMPLETED', kind: 'REVIEW', completedAt: '2028-02-29T00:30:00+09:00' }),
  ] };
  const original = structuredClone(plan);
  const view = instant => toDailyTasksByCourse(courses, plan, seoulDate(new Date(instant))).get('A');
  const tasks = view('2028-02-28T15:00:00Z');
  assert.deepEqual(tasks.map(t => t.dayOffset), [-1, 0, 1]);
  assert.deepEqual(tasks[1], {
    id: 'm2', unitId: 'u1', unitTitle: 'A 단원', dateLabel: today + ' (오늘)', dayOffset: 0,
    mission: '개념 정리', intensity: '복습', estimatedMinutes: 30, completed: true,
  });
  assert.deepEqual(view('2028-02-28T14:59:59Z').map(t => t.dayOffset), [0, 1, 2]);
  tasks[1].completed = false;
  assert.deepEqual(plan, original);
  const year = { version: 1, missions: [mission('m', 'A', { scheduledDate: '2029-01-01' })] };
  assert.equal(toDailyTasksByCourse(courses, year, '2028-12-31').get('A')[0].dayOffset, 1);
});

test('미션 종류를 표시 강도로 변환하고 이월·건너뜀 기록을 오늘 할 일로 되살리지 않는다', () => {
  const kinds = ['CONCEPT_STUDY', 'PRACTICE', 'REMEDIATION', 'REVIEW'];
  const missions = kinds.map(kind => mission(kind, 'A', { kind }));
  missions.push(mission('miss', 'A', { status: 'MISSED' }), mission('skip', 'A', { status: 'SKIPPED' }));
  const tasks = toDailyTasksByCourse([course('A')], { version: 1, missions }, today).get('A');
  assert.deepEqual(tasks.map(t => t.intensity), ['보통', '보통', '집중', '복습']);
  assert.ok(tasks.every(t => !t.completed));
  assert.equal(missions.length, 6);
});

test('기존 완료량과 승인 후 새 완료량을 합산하고 같은 미션은 중복 반영하지 않는다', () => {
  const a = course('A');
  a.plan = [{ id: 'legacy', unitId: 'u1', completed: true, estimatedMinutes: 60 }];
  const days = toDayBudgets(180, [day]);
  const first = optimizeStudyPlan({ id: 'p', startDate: today, units: toPlanningUnits([a]), days });
  assert.equal(first.requiredMinutes, 60);
  const active = approvePlan(first, null);
  const replan = () => optimizeStudyPlan({
    id: 'next', startDate: today, units: toPlanningUnits([a], active), currentPlan: active, days,
  });
  assert.equal(replan().requiredMinutes, 60);
  active.missions[0].status = 'COMPLETED';
  assert.equal(replan().requiredMinutes, 0);
  a.plan = toDailyTasksByCourse([a], active, today).get('A');
  assert.equal(replan().requiredMinutes, 60);
});

test('잘못된 시간, 응시 횟수, 숙달도, 날짜와 중복 ID를 거절한다', () => {
  for (const n of [-1, NaN, Infinity, 24.5, '2']) assert.throws(() => hoursToMinutes(n), RangeError);
  for (const n of [-1, 1441, 20.5]) assert.throws(() => toDayBudgets(n, [day]), RangeError);
  assert.throws(() => toDayBudgets(120, [day, day]), /중복/);
  assert.throws(() => toDayBudgets(120, [{ ...day, date: '2027-02-29' }]), RangeError);
  assert.throws(() => toPlanningUnits([course('A'), course('A')]), /중복/);
  assert.throws(() => toPlanningUnits([course('')]), /빈 ID/);
  const c = course('A');
  assert.throws(() => toPlanningUnits([{ ...c, units: [...c.units, ...c.units] }]), /중복/);
  for (const invalid of [{ attempts: -1 }, { attempts: 0.5 }, { attempts: 1, mastery: 101 }, { estimatedMinutes: -1 }]) {
    assert.throws(() => toPlanningUnits([{ ...c, units: [{ ...c.units[0], ...invalid }] }]), RangeError);
  }
});

test('누락된 과목과 단원, 중복 미션, 잘못된 승인 버전은 조용히 누락하지 않는다', () => {
  const m = mission('m', 'A');
  for (const version of [0, -1, 1.5]) {
    assert.throws(() => toDailyTasksByCourse([], { version, missions: [] }, today), /승인/);
  }
  for (const missions of [[{ ...m, courseId: 'B' }], [{ ...m, unitId: 'missing' }], [m, m]]) {
    assert.throws(() => toDailyTasksByCourse([course('A')], { version: 1, missions }, today), /과목|중복/);
  }
});

test('버전이 있어도 명시적으로 초안·대체 상태인 계획은 활성본으로 쓰지 않는다', () => {
  const courses = [course('A')];
  for (const status of ['DRAFT', 'SUPERSEDED']) {
    const stored = { version: 2, status, missions: [] };
    assert.throws(() => toDailyTasksByCourse(courses, stored, today), /승인/);
    assert.throws(() => toPlanningUnits(courses, stored), /승인/);
  }
  assert.deepEqual(toDailyTasksByCourse(courses, { version: 1, status: 'ACTIVE', missions: [] }, today).get('A'), []);
});

test('저장 데이터의 미확인 상태나 종류를 임의로 할 일로 변환하지 않는다', () => {
  for (const options of [{ status: 'UNKNOWN' }, { kind: 'UNKNOWN' }]) {
    const plan = { version: 1, missions: [mission('m', 'A', options)] };
    assert.throws(() => toDailyTasksByCourse([course('A')], plan, today), /미션/);
  }
});

test('과목·단원·미션 ID 모두 일치할 때만 기존 기록보다 승인본을 우선한다', () => {
  const a = course('A');
  const b = course('B');
  const task = { id: 'same', unitId: 'u1', completed: true, estimatedMinutes: 50 };
  a.plan = [{ ...task }];
  b.plan = [{ ...task }];
  const current = { version: 1, missions: [mission('same', 'A')] };
  assert.deepEqual(toPlanningUnits([a, b], current).map(u => u.completedMinutes), [0, 50]);
  current.missions[0].status = 'COMPLETED';
  assert.deepEqual(toPlanningUnits([a, b], current).map(u => u.completedMinutes), [30, 50]);
});

test('시험을 0분으로 설정하면 연결된 중복 일정도 차감하지 않고 시험 과목은 배정하지 않는다', () => {
  const a = { ...course('A'), examDate: today };
  const b = course('B');
  const days = toDayBudgets(90, [{ ...day, events: [{ minutes: 120, examId: 'A1' }] }]);
  const p = optimizeStudyPlan({
    id: 'test', startDate: today, days, units: toPlanningUnits([a, b]),
    exams: [{ id: 'A1', courseId: 'A', date: today, minutes: 0 }],
  });
  const tasks = toDailyTasksByCourse([a, b], approvePlan(p, null), today);
  assert.deepEqual(tasks.get('A'), []);
  assert.equal(tasks.get('B')[0].estimatedMinutes, 90);
});

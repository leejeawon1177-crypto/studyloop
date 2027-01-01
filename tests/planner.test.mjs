// Node 24: node --test tests/planner*.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  approvePlan, buildPlanDiff, computeUnitPriorityWeight, optimizeStudyPlan, seoulDate,
} from '../src/lib/planner.ts';

const start = '2027-01-01';
const tomorrow = '2027-01-02';
const examDate = '2027-01-03';
const unit = (courseId, options = {}) => ({
  courseId, unitId: 'u1', title: '기초', examDate,
  importance: '중', difficulty: '중', mastery: null, completedMinutes: 0, ...options,
});
const day = (baseMinutes, date = start, blockedMinutes = 0) => ({ date, baseMinutes, blockedMinutes });
const plan = (units, days, options = {}) =>
  optimizeStudyPlan({ id: 'p1', startDate: start, units, days, ...options });
const exam = (courseId, minutes) => ({ id: 'exam-' + courseId, courseId, date: start, minutes });

test('같은 u1을 쓰는 두 과목에 180 − 60 = 120분을 60분씩 배정한다', () => {
  const units = ['A', 'B'].map(id => unit(id, { estimatedMinutes: 60 }));
  const draft = plan(units, [day(180, start, 60)]);
  assert.deepEqual(draft.missions.map(m => [m.courseId, m.unitId, m.estimatedMinutes]),
    [['A', 'u1', 60], ['B', 'u1', 60]]);
  assert.deepEqual([draft.requiredMinutes, draft.allocatedMinutes, draft.deficitMinutes], [120, 120, 0]);
  assert.equal(new Set(draft.missions.map(m => m.id)).size, 2);
  assert.deepEqual(draft.alternatives, []);
});

test('구분자가 섞인 과목·단원 ID도 충돌하지 않고 동일 복합키는 거절한다', () => {
  const a = unit('A:B', { unitId: 'C', estimatedMinutes: 30 });
  const b = unit('A', { unitId: 'B:C', estimatedMinutes: 90 });
  assert.deepEqual(plan([a, b], [day(120)]).units.map(u => u.allocatedMinutes), [30, 90]);
  assert.throws(() => plan([a, a], []), /중복/);
});

test('단원별 기본값 120분, 사용자 지정값, 부분 완료와 슬롯 올림', () => {
  assert.equal(plan([unit('A')], [day(120)]).allocatedMinutes, 120);
  const result = plan([unit('A', { estimatedMinutes: 75, completedMinutes: 30 })], [day(90)]);
  assert.equal(result.requiredMinutes, 60);
  assert.equal(result.missions[0].estimatedMinutes, 60);
});

test('완료한 단원은 숙달도가 낮거나 초과 학습했어도 다시 배정하지 않는다', () => {
  for (const completedMinutes of [120, 150]) {
    const p = plan([unit('A', { mastery: 35, completedMinutes })], [day(300)]);
    assert.deepEqual(p.missions, []);
    assert.deepEqual([p.requiredMinutes, p.deficitMinutes], [0, 0]);
  }
});

test('가용 시간 0·29·30·45분과 빈 달력에서 배정량과 부족량을 보존한다', () => {
  for (const [minutes, expected] of [[0, 0], [29, 0], [30, 30], [45, 30]]) {
    const p = plan([unit('A')], [day(minutes)]);
    assert.equal(p.days[0].availableMinutes, minutes);
    assert.equal(p.allocatedMinutes, expected);
    assert.equal(p.deficitMinutes, 120 - expected);
  }
  assert.equal(plan([unit('A')], []).deficitMinutes, 120);
  assert.equal(plan([], []).deficitMinutes, 0);
});

const linked = { minutes: 120, examId: 'exam-A' };
const budgetExamples = [
  ['시험 없음', 360, [], [], 360],
  ['시험 1건', 360, [exam('A')], [], 240],
  ['같은 날 시험 2건', 360, [exam('A'), exam('B')], [], 120],
  ['시험과 별도 개인 일정', 360, [exam('A')], [{ minutes: 60 }], 180],
  ['90분 시험', 360, [exam('A', 90)], [], 270],
  ['0분이면 차감 해제', 360, [exam('A', 0)], [], 360],
  ['시험을 개인 일정으로 중복 등록', 360, [exam('A')], [linked], 240],
  ['시험이 기본 시간보다 길면 0분', 90, [exam('A')], [], 0],
  ['시험 후 45분', 165, [exam('A')], [], 45],
  ['연결된 일정의 길이가 달라도 시험 설정 우선', 360, [exam('A', 90)], [linked, linked], 270],
];
for (const [label, base, exams, events, expected] of budgetExamples) {
  test('당일 예산 · ' + label, () => {
    const p = plan([unit('C', { estimatedMinutes: 360 })], [{ ...day(base), events }],
      { exams, maxMinutesPerUnitPerDay: 360 });
    assert.equal(p.days[0].availableMinutes, expected);
    assert.equal(p.allocatedMinutes, Math.floor(expected / 30) * 30);
  });
}

test('과목별 시험은 단원이 여러 개여도 한 번만 차감하고 당일에는 다른 과목만 배정한다', () => {
  const a = unit('A', { examDate: start, estimatedMinutes: 30 });
  const units = [a, { ...a, unitId: 'u2' }, unit('B')];
  const inferred = plan(units, [day(180)]);
  assert.equal(inferred.days[0].examMinutes, 120);
  assert.deepEqual(inferred.missions.map(m => [m.courseId, m.estimatedMinutes]), [['B', 60]]);
  const manual = plan(units, [day(180)], { exams: [exam('A', 0)] });
  assert.deepEqual(manual.missions.map(m => [m.courseId, m.estimatedMinutes]), [['B', 120]]);
  assert.equal(manual.deficitMinutes, 60);
});

test('지난 시험과 당일 시험의 날짜는 유지하며 과거 예산도 사용하지 않는다', () => {
  const units = [unit('A', { examDate: '2026-12-31' }), unit('B', { examDate: start })];
  const p = plan(units, [day(300, tomorrow), day(300, '2026-12-30'), day(300)]);
  assert.deepEqual(p.days.map(d => d.date), [start, tomorrow]);
  assert.deepEqual(p.missions, []);
  assert.equal(p.deficitMinutes, 240);
  assert.ok(!p.alternatives.some(a => a.kind === 'INCREASE_BUDGET'));
});

test('시험일이 빠른 단원에 자리를 돌려주도록 역방향 간선으로 재배정한다', () => {
  const units = [
    unit('A', { importance: '상', difficulty: '상', estimatedMinutes: 30 }),
    unit('B', { importance: '하', difficulty: '하', estimatedMinutes: 30, examDate: tomorrow }),
  ];
  const p = plan(units, [day(30), day(150, tomorrow)]);
  assert.deepEqual(p.missions.map(m => [m.courseId, m.scheduledDate]), [['B', start], ['A', tomorrow]]);
  assert.equal(p.deficitMinutes, 0);
});

test('중요도와 난이도를 5·3·1로 매핑하고 부족 시 높은 가중치에 먼저 배정한다', () => {
  const levels = ['상', '중', '하'];
  const units = levels.map((level, i) => unit('C' + i, { importance: level, difficulty: level }));
  assert.deepEqual(units.map(u => computeUnitPriorityWeight(u, start)), [9.1, 4.586, 1.238]);
  const p = plan([...units].reverse(), [day(30)]);
  assert.equal(p.missions[0].courseId, 'C0');
  assert.deepEqual(p.alternatives.map(a => a.kind).sort(), ['HIGH_PRIORITY_FOCUS', 'INCREASE_BUDGET', 'TRIM_SCOPE']);
  assert.equal(p.alternatives.find(a => a.kind === 'INCREASE_BUDGET').extraMinutesPerDay, 330);
});

test('취약 보강, 문제 적용, 복습 순서와 하루 단원별 상한을 지킨다', () => {
  const u = unit('A', { examDate: '2027-01-04', mastery: 50, estimatedMinutes: 120 });
  const p = plan([u], [day(300), day(300, tomorrow), day(300, examDate)], { maxMinutesPerUnitPerDay: 60 });
  assert.equal(p.requiredMinutes, 180);
  assert.deepEqual(p.missions.map(m => m.kind), ['REMEDIATION', 'PRACTICE', 'REVIEW']);
  assert.ok(p.missions.every(m => m.estimatedMinutes <= 60));
  assert.equal(plan([{ ...u, mastery: 90, confidence: 'CONFIRMED' }], []).requiredMinutes, 90);
});

test('완료 미션을 한 번만 이월하며 과목별 변경량과 오늘 남은 시간을 계산한다', () => {
  const units = [unit('A'), unit('B')];
  const initial = plan(units, [day(240)]);
  const active = approvePlan(initial, null);
  const done = { ...active.missions[0], status: 'COMPLETED', completedAt: '2027-01-01T01:00:00Z' };
  const currentPlan = { version: 1, missions: [done, active.missions[1]] };
  const draft = plan([{ ...units[0], completedMinutes: 120 }, units[1]], [day(180)], { id: 'p2', currentPlan });
  const diff = buildPlanDiff(currentPlan.missions, draft.missions);
  assert.equal(diff.preservedCompletedCount, 1);
  assert.equal(diff.preservedCompletedMinutes, 120);
  assert.deepEqual(diff.unitChanges, [
    { courseId: 'B', unitId: 'u1', beforeMinutes: 120, afterMinutes: 60, deltaMinutes: -60 },
  ]);
  const next = approvePlan(draft, currentPlan);
  assert.equal(next.version, 2);
  assert.deepEqual(next.missions.filter(m => m.status === 'COMPLETED'), [done]);
  assert.equal(next.allocatedMinutes, 60);
  assert.equal(currentPlan.missions.length, 2);
});

test('기준 버전 불일치, 재승인과 초안 생성 후 추가 완료를 차단한다', () => {
  const p = plan([unit('A')], [day(60)]);
  const currentPlan = approvePlan(p, null);
  const draft = plan([unit('A')], [day(60)], { id: 'p2', currentPlan });
  const latest = approvePlan(draft, currentPlan);
  assert.throws(() => approvePlan(p, currentPlan), /버전/);
  assert.throws(() => approvePlan(draft, latest), /버전/);
  assert.throws(() => approvePlan(draft, null), /버전/);
  assert.throws(() => approvePlan(draft, {
    version: 1, missions: [{ ...p.missions[0], status: 'COMPLETED' }],
  }), /완료 기록/);
});

test('한국 자정과 윤년을 처리하고 잘못된 날짜를 거절한다', () => {
  assert.equal(seoulDate(new Date('2028-02-28T14:59:59Z')), '2028-02-28');
  assert.equal(seoulDate(new Date('2028-02-28T15:00:00Z')), '2028-02-29');
  for (const date of ['2027-02-29', '2027-13-01', '2027-1-01', '']) {
    assert.throws(() => plan([unit('A', { examDate: date })], []), RangeError);
  }
});

test('정수가 아닌 시간·음수·유효하지 않은 시험 링크·중복 날짜를 거절한다', () => {
  for (const invalid of [1.5, -1, NaN, Infinity, '120']) {
    assert.throws(() => plan([unit('A', { estimatedMinutes: invalid })], []), RangeError);
    assert.throws(() => plan([], [day(invalid)]), RangeError);
    assert.throws(() => plan([], [day(100)], { exams: [exam('A', invalid)] }), RangeError);
  }
  assert.throws(() => plan([], [day(10), day(20)]), /중복/);
  assert.throws(() => plan([], [{ ...day(120), events: [linked] }]), /시험 ID/);
});

test('같은 입력에는 같은 결과를 반환하고 입력값을 수정하지 않는다', () => {
  const input = { id: 'demo', startDate: start, units: [unit('A')], days: [day(30, tomorrow), day(90)] };
  const copy = structuredClone(input);
  const p = optimizeStudyPlan(input);
  assert.deepEqual(input, copy);
  assert.deepEqual(optimizeStudyPlan(input), p);
});

test('같은 초안 ID를 재사용해도 이월한 완료 미션과 새 미션 ID가 다르다', () => {
  const units = [unit('A')];
  const [old] = plan(units, [day(30)]).missions;
  const done = { ...old, status: 'COMPLETED', completedAt: '2027-01-01T00:00:00Z' };
  const currentPlan = { version: 1, missions: [done] };
  const next = plan(units, [day(120)], { currentPlan });
  assert.equal(new Set(next.missions.map(m => m.id)).size, 2);
  assert.throws(() => plan(units, [], { currentPlan: { version: 1, missions: [done, done] } }), /중복/);
});

test('실제 완료 시각의 서울 날짜에서 시간과 하루 단원 한도를 차감한다', () => {
  const [m] = plan([unit('A')], [day(30)]).missions;
  const done = { ...m, status: 'COMPLETED', completedAt: '2027-01-01T15:01:00Z' };
  const p = plan([unit('A', { estimatedMinutes: 180 })], [day(180, tomorrow)], {
    startDate: tomorrow, currentPlan: { version: 1, missions: [done] },
  });
  assert.equal(p.days[0].availableMinutes, 150);
  assert.equal(p.allocatedMinutes, 90);
});

test('일정만 옮겨도 일별 차이가 보이고 사라진 완료 미션을 보존으로 집계하지 않는다', () => {
  const [m] = plan([unit('A')], [day(30)]).missions;
  const diff = buildPlanDiff([m], [{ ...m, scheduledDate: tomorrow }]);
  assert.deepEqual(diff.dayChanges.map(c => [c.date, c.deltaMinutes]), [[start, -30], [tomorrow, 30]]);
  assert.equal(buildPlanDiff([{ ...m, status: 'COMPLETED' }], []).preservedCompletedCount, 0);
});

test('시험이 기본 시간을 초과한 날에도 권장 증액을 적용하면 부족량이 감소한다', () => {
  const units = [unit('C', { estimatedMinutes: 30, examDate: tomorrow })];
  const config = { exams: [exam('A'), exam('B')] };
  const p = plan(units, [day(120)], config);
  const offer = p.alternatives.find(a => a.kind === 'INCREASE_BUDGET');
  assert.equal(offer.extraMinutesPerDay, 150);
  assert.equal(plan(units, [day(120 + offer.extraMinutesPerDay)], config).deficitMinutes, 0);
});

test('하루를 넘기는 증액이나 슬롯을 추가할 수 없는 증액은 제안하지 않는다', () => {
  const p = plan([unit('A')], [day(1439, start, 1439)]);
  assert.ok(!p.alternatives.some(a => a.kind === 'INCREASE_BUDGET'));
});

test('같은 과목에서 같은 날 시험이 2건이면 별도 ID를 각각 차감한다', () => {
  const exams = [exam('A', 50), { ...exam('A', 70), id: 'second' }];
  const p = plan([unit('A', { examDate: start }), unit('B')], [day(180)], { exams });
  assert.equal(p.days[0].examMinutes, 120);
  assert.deepEqual(p.missions.map(m => [m.courseId, m.estimatedMinutes]), [['B', 60]]);
  assert.throws(() => plan([], [], { exams: [exam('A'), exam('A')] }), /중복/);
});

test('두 과목의 공통 단원 ID에 선수 단원 가산점이 섞이지 않는다', () => {
  const pre = unit('A', { unitId: 'u2', prerequisiteUnitIds: ['u1'], estimatedMinutes: 0 });
  const units = [unit('B'), unit('A'), pre];
  const draft = plan(units, [day(30), day(0, tomorrow)]);
  assert.equal(draft.missions[0].courseId, 'A');
  const focus = plan(units, [day(30)], { strategy: 'HIGH_PRIORITY_FOCUS' });
  assert.equal(focus.units[0].priority, Math.round(draft.units[0].priority ** 1.35 * 1000) / 1000);
});

test('서울 날짜가 실행 환경에 의존할 수 있는 완료 시각은 거절한다', () => {
  const [m] = plan([unit('A')], [day(30)]).missions;
  const done = { ...m, status: 'COMPLETED', completedAt: '2027-01-01T23:30:00' };
  assert.throws(() => plan([unit('A')], [day(120)], {
    currentPlan: { version: 1, missions: [done] },
  }), RangeError);
});

test('지난 시험의 부족량을 다른 단원의 증액 제안에 더하지 않는다', () => {
  const units = [unit('A', { examDate: '2026-12-31' }), unit('B', { estimatedMinutes: 30 })];
  const p = plan(units, [day(0), day(0, tomorrow)]);
  const offer = p.alternatives.find(a => a.kind === 'INCREASE_BUDGET');
  assert.equal(offer.dates.length * offer.extraMinutesPerDay, 30);
});

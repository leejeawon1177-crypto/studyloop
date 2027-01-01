// Node 24. HY planner.js lines 30–61, 138–152 and 276–294 define the objective.
// Compare totals, not the matrix itself: multiple optimal assignments can tie.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { optimizeStudyPlan } from '../src/lib/planner.ts';

const rank = { 하: 1, 중: 3, 상: 5 };
const date = d => '2027-01-0' + d;
const levels = Object.keys(rank);
const slot = 30;
let seed;
function pick(n) {
  seed = (seed * 16807) % 2147483647;
  return Math.floor((seed / 2147483647) * n);
}

function sample(k) {
  const count = 2 + (k % 2);
  const exams = Array.from({ length: count }, () => 2 + pick(4));
  const units = exams.map((d, i) => ({
    courseId: 'course-' + i, unitId: 'u1', title: '공통 단원',
    examDate: date(d), importance: levels[pick(3)], difficulty: levels[pick(3)],
    mastery: null, estimatedMinutes: slot * (1 + pick(5)), completedMinutes: 0,
  }));
  // Two units in one course share one exam. Units in other courses share its ID.
  if (k % 4 === 0) units.push({ ...units[0], unitId: 'u2', title: '다음 단원', estimatedMinutes: 60 });
  const days = Array.from({ length: Math.max(...exams) - 1 }, (_, i) => ({
    date: date(i + 1), baseMinutes: slot * pick(10), blockedMinutes: 0,
  }));
  return { id: 'test', startDate: date(1), units, days };
}

function check(input) {
  const { units, days } = input;
  const need = units.map(u => u.estimatedMinutes / slot);
  const cap = days.map(day => {
    const exams = new Set(units.filter(u => u.examDate === day.date).map(u => u.courseId));
    return Math.max(0, Math.floor((day.baseMinutes - day.blockedMinutes - 120 * exams.size) / slot));
  });
  // No prior score, credit=3, no tendencies, weak concepts or prerequisites.
  const points = units.map(u => {
    const due = Number(u.examDate.slice(-2));
    const raw = rank[u.importance] * (0.6 + 0.4 * rank[u.difficulty] / 5)
      * (1.25 - 0.85 * 0.4) * (1 + 2 / (due - 1));
    const weight = Math.round((raw + Number.EPSILON) * 1000) / 1000;
    return days.map((day, i) => {
      const left = due - Number(day.date.slice(-2));
      const bias = 1 - 0.04 * (i / Math.max(1, days.length - 1)) + (left <= 2 ? 0.05 : 0);
      return left > 0 ? Math.round(weight * bias * 10000) : 0;
    });
  });
  // Visit every feasible integer matrix, including underfilled days and empty rows.
  let bestSlots = -1, bestProfit = -1, matrices = 0;
  const remaining = [...need], free = [...cap];
  function enumerate(cell, slots, profit) {
    if (cell === units.length * days.length) {
      matrices++;
      if (slots > bestSlots || (slots === bestSlots && profit > bestProfit)) {
        bestSlots = slots;
        bestProfit = profit;
      }
      return;
    }
    const r = Math.floor(cell / days.length), c = cell % days.length;
    const limit = points[r][c] ? Math.min(4, remaining[r], free[c]) : 0;
    for (let x = 0; x <= limit; x++) {
      remaining[r] -= x;
      free[c] -= x;
      enumerate(cell + 1, slots + x, profit + x * points[r][c]);
      remaining[r] += x;
      free[c] += x;
    }
  }
  enumerate(0, 0, 0);

  const plan = optimizeStudyPlan(structuredClone(input));
  const allocated = units.map(() => days.map(() => 0));
  let slots = 0, profit = 0;
  for (const m of plan.missions) {
    const r = units.findIndex(u => u.courseId === m.courseId && u.unitId === m.unitId);
    const c = days.findIndex(day => day.date === m.scheduledDate);
    assert(r >= 0 && c >= 0, '알 수 없는 과목·단원 또는 날짜');
    assert(m.scheduledDate < units[r].examDate, '시험일 이후 배정');
    const n = m.estimatedMinutes / slot;
    assert(Number.isInteger(m.estimatedMinutes) && Number.isInteger(n) && n > 0, '30분 단위 위반');
    assert((allocated[r][c] += n) <= 4, '단원당 하루 120분 초과');
    assert((remaining[r] -= n) >= 0, '단원 필요 시간 초과');
    assert((free[c] -= n) >= 0, '가용 시간 초과');
    slots += n;
    profit += n * points[r][c];
  }
  assert.equal(slots, bestSlots, '배정량 미달');
  assert.equal(profit, bestProfit, '가중치 합 미달');
  const deficit = slot * (need.reduce((a, b) => a + b, 0) - bestSlots);
  assert.equal(plan.deficitMinutes, deficit, '부족 시간 불일치');
  return { matrices };
}


test('512개 소형 입력에서 모든 배정 조합을 탐색한 최적값과 비교한다', t => {
  seed = 20270101;
  let total = 0;
  for (let k = 0; k < 512; k++) {
    const input = sample(k);
    try {
      total += check(input).matrices;
    } catch (error) {
      t.diagnostic(JSON.stringify({ k, input }));
      throw error;
    }
  }
  t.diagnostic(`비교한 배정 조합 ${total}개`);
});

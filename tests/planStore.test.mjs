import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { beforeEach, test } from 'node:test';
import { optimizeStudyPlan } from '../src/lib/planner.ts';

// Next resolves extensionless TS imports. Supply the same resolution to Node 24.
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.endsWith('/planStore.ts') &&
        ['./planner', './plannerAdapter', './supabase'].includes(specifier)) {
      return next(specifier + '.ts', context);
    }
    return next(specifier, context);
  },
});
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://studyloop.invalid';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'local-test-only';
const { loadStudySettings, saveStudySettings, loadActivePlan, approveAndSavePlan, setMissionCompleted } =
  await import('../src/lib/planStore.ts');
hooks.deregister();

const today = '2027-01-01';
const user = '11111111-1111-4111-8111-111111111111';
const settings = {
  dailyBaseMinutes: 180,
  days: [{ date: today, baseMinutes: 180, blockedMinutes: 60, events: [{ examId: 'e', minutes: 90 }] }],
  exams: [{ id: 'e', courseId: 'other', date: today, minutes: 0 }],
};
function draft(currentPlan = null) {
  return optimizeStudyPlan({
    id: 'plan', startDate: today, currentPlan, days: settings.days, exams: settings.exams,
    units: ['A', 'B'].map(courseId => ({
      courseId, unitId: 'u1', title: '단원', examDate: '2027-01-02',
      importance: '중', difficulty: '하', mastery: null, estimatedMinutes: 60,
    })),
  });
}

const memory = new Map();
const requests = [];
const replies = [];
beforeEach(() => {
  memory.clear();
  requests.length = replies.length = 0;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => memory.get(key) ?? null,
    setItem: (key, value) => memory.set(key, value),
  } });
  // Use the real Supabase client, intercept only HTTP and never load project credentials.
  globalThis.fetch = async (url, options) => {
    const { pathname, searchParams } = new URL(url);
    requests.push({ path: pathname, params: searchParams, method: options.method,
      body: options.body && JSON.parse(options.body) });
    const [data, status = 200] = replies.shift() ?? [{ message: 'unexpected request' }, 400];
    return Response.json(data, { status });
  };
});

test('게스트 · 설정과 계획이 없으면 null, 0분도 보존', async () => {
  assert.equal(await loadStudySettings(null), null);
  assert.equal(await loadActivePlan(null), null);
  for (const dailyBaseMinutes of [0, 1440, 180]) {
    const saved = await saveStudySettings(null, { ...settings, dailyBaseMinutes });
    assert.equal(saved.days[0].baseMinutes, dailyBaseMinutes);
    assert.ok(Number.isFinite(Date.parse(saved.updatedAt)));
    assert.deepEqual(await loadStudySettings(null), saved);
  }
  assert.equal(settings.days[0].baseMinutes, 180);
  assert.deepEqual(requests, []);
});

test('잘못된 분량과 시험 연결은 저장 전 거절', async () => {
  for (const value of [-1, 1441, 0.5, NaN, '60']) {
    await assert.rejects(saveStudySettings(null, { ...settings, dailyBaseMinutes: value }));
  }
  await assert.rejects(saveStudySettings(user, { ...settings, exams: [] }), /시험/);
  assert.equal(memory.size, 0);
  assert.equal(requests.length, 0);
});

test('게스트 · 동시 최초 승인과 재승인에서 한 건만 적용', async () => {
  for (const version of [1, 2]) {
    const next = draft(await loadActivePlan(null));
    const result = await Promise.allSettled([approveAndSavePlan(null, next), approveAndSavePlan(null, next)]);
    assert.equal(result.filter(r => r.status === 'fulfilled').length, 1);
    assert.match(result.find(r => r.status === 'rejected').reason.message, /버전/);
    assert.equal((await loadActivePlan(null)).version, version);
  }
  assert.equal(requests.length, 0);
});

test('게스트 · 완료 시각 유지, 취소, 완료 변경 뒤 초안 거절, 승인 시 이력 보존', async () => {
  const v1 = await approveAndSavePlan(null, draft());
  const stale = draft(v1);
  const id = v1.missions[0].id;
  const done = await setMissionCompleted(null, 1, id, true);
  assert.equal(done.missions[0].status, 'COMPLETED');
  assert.ok(Number.isFinite(Date.parse(done.missions[0].completedAt)));
  assert.deepEqual(await setMissionCompleted(null, 1, id, true), done);
  await assert.rejects(approveAndSavePlan(null, stale), /완료/);
  const v2 = await approveAndSavePlan(null, draft(done));
  assert.equal(v2.version, 2);
  assert.equal(v2.missions.find(m => m.id === id).completedAt, done.missions[0].completedAt);
  await assert.rejects(setMissionCompleted(null, 1, id, false), /버전/);
  await assert.rejects(setMissionCompleted(null, 2, 'missing', true), /미션/);
  const reset = await setMissionCompleted(null, 2, id, false);
  assert.equal(reset.missions.find(m => m.id === id).completedAt, null);
  assert.equal(reset.missions.find(m => m.id === id).status, 'PENDING');
  assert.deepEqual(await loadActivePlan(null), reset);
  assert.equal(requests.length, 0);
});

test('게스트 · 저장 공간 부족과 손상된 저장값은 성공으로 처리하지 않는다', async () => {
  const active = await approveAndSavePlan(null, draft());
  localStorage.setItem = () => { throw new Error('quota'); };
  await assert.rejects(setMissionCompleted(null, 1, active.missions[0].id, true), /quota/);
  await assert.rejects(saveStudySettings(null, settings), /quota/);
  assert.deepEqual(await loadActivePlan(null), active);
  const key = [...memory.keys()][0];
  memory.set(key, '{');
  await assert.rejects(approveAndSavePlan(null, draft()), SyntaxError);
  assert.equal(memory.get(key), '{');
});

function planRow(p) {
  return {
    draft_id: p.id, user_id: user, version: 1, base_version: p.baseVersion, status: 'ACTIVE',
    approved_at: '2027-01-01T00:00:00Z', start_date: p.startDate, days_json: p.days,
    missions_json: p.missions, units_json: p.units, alternatives_json: p.alternatives,
    required_minutes: p.requiredMinutes, allocated_minutes: p.allocatedMinutes, deficit_minutes: p.deficitMinutes,
  };
}

test('계정 · 설정 조회와 upsert는 본인 ID를 사용하고 게스트 저장값을 유지', async () => {
  await saveStudySettings(null, { ...settings, dailyBaseMinutes: 90 });
  const row = { user_id: user, daily_base_minutes: 180, days: settings.days, exams: settings.exams };
  const stored = { ...row, updated_at: '2027-01-01T00:00:00Z' };
  replies.push([[]], [stored], [[stored]]);
  assert.equal(await loadStudySettings(user), null);
  const saved = await saveStudySettings(user, settings);
  assert.deepEqual(await loadStudySettings(user), saved);
  assert.equal(saved.updatedAt, stored.updated_at);
  assert.deepEqual(requests[1].body, row);
  assert.equal(requests[1].params.get('on_conflict'), 'user_id');
  assert.equal(requests[2].params.get('user_id'), 'eq.' + user);
  assert.equal((await loadStudySettings(null)).dailyBaseMinutes, 90);
});

test('계정 · ACTIVE 조회 후 검증한 초안만 승인 RPC로 보내고 서버 버전을 사용', async () => {
  const p = draft();
  const row = planRow(p);
  replies.push([[]], [row], [[row]]);
  const active = await approveAndSavePlan(user, p);
  assert.deepEqual(active, { ...p, version: 1, status: 'ACTIVE', approvedAt: row.approved_at });
  assert.equal(requests[0].params.get('status'), 'eq.ACTIVE');
  assert.equal(requests[0].params.get('user_id'), 'eq.' + user);
  assert.equal(requests[1].path, '/rest/v1/rpc/approve_study_plan');
  assert.deepEqual(requests[1].body, { p_user_id: user, p_draft: p });
  await assert.rejects(approveAndSavePlan(user, p), /버전/);
  assert.equal(requests.length, 3);
  assert.equal(memory.size, 0);
});

test('계정 · 클라이언트 검증 이후 발생한 승인 충돌도 서버 오류로 전달', async () => {
  replies.push([[]], [{ code: '40001', message: 'conflict' }, 409]);
  await assert.rejects(approveAndSavePlan(user, draft()), { code: '40001' });
  assert.equal(requests.length, 2);
  assert.equal(memory.size, 0);
});

test('계정 · 미션 하나만 명시적으로 갱신하고 서버 완료 시각을 읽는다', async () => {
  const row = planRow(draft());
  const m = row.missions_json[0];
  m.completedAt = '2027-01-01T01:00:00.000Z';
  m.status = 'COMPLETED';
  replies.push([row]);
  const result = await setMissionCompleted(user, 1, m.id, true);
  assert.equal(requests[0].path, '/rest/v1/rpc/set_study_mission_completion');
  assert.deepEqual(requests[0].body, {
    p_user_id: user, p_version: 1, p_mission_id: m.id, p_completed: true,
  });
  assert.equal(result.missions[0].completedAt, m.completedAt);
  assert.equal(requests.length, 1);
});

test('계정 · 권한 오류나 빈 사용자 ID는 게스트 폴백 없이 거절', async () => {
  await approveAndSavePlan(null, draft());
  replies.push([{ code: '42501', message: 'denied' }, 403]);
  await assert.rejects(loadActivePlan(user), { code: '42501' });
  await assert.rejects(loadActivePlan(''), /ID/);
  assert.equal(requests.length, 1);
  assert.equal((await loadActivePlan(null)).version, 1);
});

test('잘못된 예정일·미션 종류·ID·일정 배열은 저장을 거절', async () => {
  for (const edit of [
    p => { p.missions[0].scheduledDate = '2027-02-30'; },
    p => { p.missions[0].kind = 'INVALID'; },
    p => { p.missions[0].unitId = 4; },
    p => { p.days = null; },
  ]) {
    const p = draft();
    edit(p);
    await assert.rejects(approveAndSavePlan(null, p));
    assert.equal(memory.size, 0);
  }
});

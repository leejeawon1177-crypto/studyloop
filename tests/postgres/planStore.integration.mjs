// Node 24. Run only inside a disposable local cluster. The cluster owns this fixture.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { mkdtempDisposableSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { setTimeout as wait } from 'node:timers/promises';
import { optimizeStudyPlan } from '../../src/lib/planner.ts';

// Requires initdb, pg_ctl and the test-only pg driver (can be supplied via NODE_PATH).
// Never connects to an existing cluster. Local socket only, inside a private directory.
const pg = createRequire(import.meta.url)('pg');
const migration = await readFile(new URL('../../supabase/migrations/20270101090000_planner_storage.sql', import.meta.url), 'utf8');
const cluster = mkdtempDisposableSync('/tmp/studyloop-pg-');
const host = cluster.path;
const db = 'postgres';
const data = host + '/data';
const alice = randomUUID(), bob = randomUUID();
const clients = [];

async function connect(database = db, role = 'postgres', claim = '') {
  const c = new pg.Client({ host, port: 5432, database, user: 'postgres', ssl: false,
    connectionTimeoutMillis: 5000, statement_timeout: 10000 });
  await c.connect();
  clients.push(c);
  if (role !== 'postgres') {
    await c.query(role === 'authenticated' ? 'set role authenticated' : 'set role anon');
    await c.query("select set_config('request.jwt.claim.sub', $1, false)", [claim]);
  }
  return c;
}

async function scalar(c, sql, args = []) {
  const { rows } = await c.query(sql, args);
  assert.equal(rows.length, 1);
  return rows[0].value;
}
const reject = (promise, code, constraint) => assert.rejects(promise, err =>
  err instanceof pg.DatabaseError && err.code === code && (!constraint || err.constraint === constraint));
const approve = (c, draft, user = alice) =>
  scalar(c, 'select public.approve_study_plan($1::uuid, $2::jsonb) as value', [user, draft]);
const toggle = (c, version, id, done, user = alice) =>
  scalar(c, 'select public.set_study_mission_completion($1::uuid,$2::int,$3::text,$4::boolean) as value',
    [user, version, id, done]);
const history = async c => (await c.query(
  'select to_jsonb(p) as value from public.study_plans p order by version')).rows.map(r => r.value);

function draft(row) {
  return optimizeStudyPlan({
    id: randomUUID(), startDate: '2027-01-01',
    currentPlan: row ? { version: row.version, missions: row.missions_json } : null,
    days: [{ date: '2027-01-01', baseMinutes: 180, blockedMinutes: 0 }],
    units: ['A', 'B'].map(courseId => ({ courseId, unitId: 'u1', title: '기초', examDate: '2027-01-02',
      estimatedMinutes: 60, importance: '중', difficulty: '중', mastery: null })),
  });
}

async function run() {
  const admin = await connect();
  assert.equal(await scalar(admin, 'select inet_server_addr() is null as value'), true);
  await admin.query('create role authenticated nologin; create role anon nologin');
  await admin.query(`
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid$$;
    grant usage on schema auth, public to authenticated, anon;
    grant execute on function auth.uid() to authenticated, anon;
  `);
  await admin.query('insert into auth.users values ($1), ($2)', [alice, bob]);
  await admin.query(migration);
  const a = await connect(db, 'authenticated', alice);
  const a2 = await connect(db, 'authenticated', alice);
  const b = await connect(db, 'authenticated', bob);
  const anon = await connect(db, 'anon');
  for (const [c, id] of [[a, alice], [a2, alice], [b, bob], [anon, null]]) {
    assert.equal(await scalar(c, 'select auth.uid() as value'), id);
  }
  assert.equal(await scalar(admin, `select count(*)::int as value from pg_class
    where oid in ('public.study_plans'::regclass,'public.study_settings'::regclass) and relrowsecurity`), 2);

  const insert = "insert into public.study_settings(user_id,daily_base_minutes,days,exams) values ($1,$2,'[]','[]')";
  const update = 'update public.study_settings set daily_base_minutes=$2 where user_id=$1';
  const settings = 'select user_id, daily_base_minutes, updated_at from public.study_settings';
  await reject(b.query(insert, [alice, 60]), '42501');
  await a.query(insert, [alice, 0]);
  const initial = (await a.query(settings)).rows[0];
  assert.equal(initial.daily_base_minutes, 0);
  await reject(a.query('update public.study_settings set user_id=$1', [bob]), '42501');
  for (const key of ['days', 'exams']) {
    await reject(a.query(`update public.study_settings set ${key}='{}'`), '23514');
  }
  await b.query(insert, [bob, 30]);
  assert.equal((await b.query(update, [alice, 80])).rowCount, 0);
  assert.equal((await a.query(update, [alice, 1440])).rowCount, 1);
  for (const minutes of [-1, 1441]) await reject(a.query(update, [alice, minutes]), '23514');
  const own = (await a.query(settings)).rows;
  assert.equal(own.length, 1);
  assert.equal(own[0].user_id, alice);
  assert.equal(own[0].daily_base_minutes, 1440);
  assert(own[0].updated_at > initial.updated_at);
  assert.deepEqual((await b.query(settings)).rows.map(r => r.user_id), [bob]);
  const days = [{ date: '2027-01-01', baseMinutes: 180, blockedMinutes: 15, events: [{ minutes: 30, examId: 'x' }] }];
  const exams = [{ id: 'x', courseId: 'A', date: '2027-01-01', minutes: 0 }];
  const upsert = `insert into public.study_settings(user_id,daily_base_minutes,days,exams)
    values ($1,180,$2,$3) on conflict (user_id) do update set
    daily_base_minutes=excluded.daily_base_minutes, days=excluded.days, exams=excluded.exams returning *`;
  const save = (d, e) => a.query(upsert, [alice, JSON.stringify(d), JSON.stringify(e)]);
  const { rows: [saved] } = await save(days, exams);
  assert.deepEqual(saved.days, days);
  assert.deepEqual(saved.exams, exams);
  await reject(save(days, []), '22023');
  await reject(save(days, [...exams, ...exams]), '22023');
  await reject(save([{ ...days[0], date: '2027-02-30' }], exams), '22023');
  await reject(a.query('delete from public.study_settings'), '42501');
  await reject(anon.query(settings), '42501');
  await reject(history(anon), '42501');
  await reject(approve(anon, draft()), '42501');
  await reject(approve(b, draft()), '42501');
  await reject(a.query('insert into public.study_plans default values'), '42501');
  await reject(a.query('update public.study_plans set version=1'), '42501');
  await reject(a.query('delete from public.study_plans'), '42501');
  await reject(approve(a, { ...draft(), missions: {} }), '22023');
  const duplicate = draft();
  duplicate.missions[1].id = duplicate.missions[0].id;
  await reject(approve(a, duplicate), '22023');
  const invalidDate = draft();
  invalidDate.missions[0].scheduledDate = '2027-02-30';
  await reject(approve(a, invalidDate), '22023');
  const invalidUnit = draft();
  invalidUnit.missions[0].unitId = 1;
  await reject(approve(a, invalidUnit), '22023');
  assert.deepEqual(await history(admin), []);
  console.log('PASS settings bounds, owner isolation, direct grants and invalid draft');

  // Make overlap observable. A fast sequential replay is not a concurrency test.
  async function race(previous) {
    const first = draft(previous), second = draft(previous);
    const version = (previous?.version ?? 0) + 1;
    await a.query('begin');
    let row, other;
    try {
      row = await approve(a, first);
      other = approve(a2, second).then(result => ({ result }), error => ({ error }));
      const deadline = Date.now() + 5000;
      while (!await scalar(admin, 'select $1::int = any(pg_blocking_pids($2::int)) as value',
        [a.processID, a2.processID])) {
        assert(Date.now() < deadline, 'No concurrent approval lock observed');
        await wait(10);
      }
      await a.query('commit');
    } catch (err) {
      await a.query('rollback');
      throw err;
    }
    const { error } = await other;
    assert(error instanceof pg.DatabaseError, 'Concurrent approval should fail');
    assert.equal(error.code, '40001');
    await reject(approve(a2, second), '40001'); // also stale in a fresh transaction
    assert.equal(row.user_id, alice);
    assert.equal(row.draft_id, first.id);
    assert.equal(row.version, version);
    assert.equal(row.base_version, previous?.version ?? null);
    assert.equal(row.status, 'ACTIVE');
    assert.equal(row.start_date, first.startDate);
    assert(row.approved_at);
    assert.deepEqual(row.days_json, first.days);
    assert.deepEqual(row.missions_json, first.missions);
    assert.deepEqual(row.units_json, first.units);
    assert.deepEqual(row.alternatives_json, first.alternatives);
    assert.deepEqual([row.required_minutes, row.allocated_minutes, row.deficit_minutes],
      [first.requiredMinutes, first.allocatedMinutes, first.deficitMinutes]);
    const rows = await history(a);
    assert.deepEqual(rows.map(p => p.version), Array.from({ length: version }, (_, i) => i + 1));
    assert.deepEqual(rows.filter(p => p.status === 'ACTIVE'), [row]);
    console.log('PASS concurrent approval and stale replay, version', version);
    return row;
  }

  const v1 = await race(null);
  const id = v1.missions_json[0].id;
  assert.deepEqual(await history(b), []);
  await reject(toggle(b, 1, id, true), '42501');
  await reject(toggle(anon, 1, id, true), '42501');
  await reject(toggle(a, 1, id, null), '22023');
  await reject(toggle(a, 1, '', true), '22023');
  await reject(toggle(a, 1, 'unknown', true), 'P0002');
  const stale = draft(v1);
  const completed = await toggle(a, 1, id, true);
  const done = completed.missions_json[0];
  assert.equal(completed.version, 1);
  assert.equal(completed.id, v1.id);
  assert.equal(done.status, 'COMPLETED');
  assert(Number.isFinite(Date.parse(done.completedAt)));
  assert.deepEqual(completed.missions_json.slice(1), v1.missions_json.slice(1));
  assert.deepEqual((await toggle(a2, 1, id, true)).missions_json, completed.missions_json);
  await reject(approve(a, stale), '40001');
  const oldDone = draft(completed);
  const edited = structuredClone(oldDone);
  edited.missions.find(m => m.status === 'COMPLETED').estimatedMinutes += 30;
  await reject(approve(a, edited), '40001');
  const undone = await toggle(a, 1, id, false);
  assert.deepEqual(undone.missions_json, v1.missions_json);
  assert.deepEqual((await toggle(a2, 1, id, false)).missions_json, v1.missions_json);
  await reject(approve(a, oldDone), '40001');
  await wait(10);
  const redone = await toggle(a2, 1, id, true);
  assert(Date.parse(redone.missions_json[0].completedAt) > Date.parse(done.completedAt));
  await reject(approve(a, oldDone), '40001'); // identical IDs and statuses, different completion time
  assert.deepEqual(await history(a), [redone]);
  console.log('PASS completion idempotence, stale snapshots and completion owner isolation');

  const v2 = await race(redone);
  assert.deepEqual(v2.missions_json.filter(m => m.status === 'COMPLETED'), [redone.missions_json[0]]);
  await reject(toggle(a, 1, id, false), '40001');
  // Two different completions must not overwrite each other.
  const secondId = v2.missions_json.find(m => m.status === 'PENDING').id;
  await Promise.all([toggle(a, 2, id, false), toggle(a2, 2, secondId, true)]);
  const current = (await history(a)).at(-1);
  assert.equal(current.missions_json.find(m => m.id === id).status, 'PENDING');
  assert.equal(current.missions_json.find(m => m.id === secondId).status, 'COMPLETED');
  await reject(approve(a, draft(v2)), '40001');
  const before = await history(admin);
  await reject(admin.query("update public.study_plans set status='ACTIVE' where version=1"),
    '23505', 'study_plans_one_active_per_user');
  await reject(admin.query("update public.study_plans set version=2,base_version=1 where version=1"), '23505');
  console.log('PASS independent concurrent mission writes and unique constraints');
  assert.equal(before[0].status, 'SUPERSEDED');
  assert.deepEqual(before[0].missions_json, redone.missions_json);
  // Force the new version's INSERT to fail after retirement of the old active row.
  await admin.query('alter table public.study_plans add constraint fixture_reject_v3 check (version <> 3)');
  await reject(approve(a, draft(current)), '23514', 'fixture_reject_v3');
  assert.deepEqual(await history(admin), before);
  assert.deepEqual(await history(b), []);
  const otherUserPlan = await approve(b, draft(), bob);
  assert.equal(otherUserPlan.version, 1);
  assert.equal(otherUserPlan.user_id, bob);
  assert.deepEqual(await history(b), [otherUserPlan]);
  assert.deepEqual(await history(a), before);
  console.log('PASS completed history retained, old version blocked and failed INSERT rolled back');
}

execFileSync('initdb', ['-D', data, '-U', 'postgres', '--locale=C', '--encoding=UTF8',
  '--auth-local=trust', '--auth-host=reject']);
execFileSync('pg_ctl', ['-D', data, '-l', host + '/server.log', '-o', `-h '' -k ${host} -p 5432`, '-w', 'start']);
try {
  await run();
} finally {
  await Promise.allSettled(clients.map(c => c.end()));
  execFileSync('pg_ctl', ['-D', data, '-w', 'stop']);
  cluster.remove();
}

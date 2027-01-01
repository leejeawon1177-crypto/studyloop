-- StudyLoop | 새 Supabase 프로젝트 또는 아직 두 테이블이 없는 프로젝트에서 한 번 실행합니다.
-- 기존 courses 테이블과 학습 데이터는 변경하지 않습니다. 실패 시 전체 변경을 취소합니다.
begin;

create table public.study_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  daily_base_minutes integer not null check (daily_base_minutes between 0 and 1440),
  days jsonb not null default '[]' check (jsonb_typeof(days) = 'array'),
  exams jsonb not null default '[]' check (jsonb_typeof(exams) = 'array'),
  updated_at timestamptz not null default now()
);

create function public.touch_study_settings()
returns trigger language plpgsql set search_path = '' as $$
begin
  if jsonb_typeof(new.days) is distinct from 'array' or jsonb_typeof(new.exams) is distinct from 'array' then
    raise exception 'Expected day and exam arrays' using errcode = '23514';
  end if;
  if exists (
    select 1 from jsonb_array_elements(new.days) as d(item)
    where coalesce(item ->> 'date', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or jsonb_typeof(item -> 'blockedMinutes') is distinct from 'number'
       or (item ->> 'blockedMinutes') !~ '^[0-9]+$'
       or (item ? 'events' and jsonb_typeof(item -> 'events') <> 'array')
  ) or exists (
    select 1 from jsonb_array_elements(new.exams) as e(item)
    where coalesce(item ->> 'date', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or jsonb_typeof(item -> 'id') is distinct from 'string' or btrim(item ->> 'id') = ''
       or jsonb_typeof(item -> 'courseId') is distinct from 'string' or btrim(item ->> 'courseId') = ''
       or (item ? 'minutes' and (jsonb_typeof(item -> 'minutes') <> 'number'
           or (item ->> 'minutes')::integer not between 0 and 1440))
  ) or exists (
    select 1 from jsonb_array_elements(new.days) as d(item) group by item ->> 'date' having count(*) > 1
  ) or exists (
    select 1 from jsonb_array_elements(new.exams) as e(item) group by item ->> 'id' having count(*) > 1
  ) then
    raise exception 'Invalid planner settings' using errcode = '22023';
  end if;
  perform (item ->> 'date')::date from jsonb_array_elements(new.days || new.exams) as calendar(item);
  if exists (
    select 1 from jsonb_array_elements(new.days) as d(item)
    cross join lateral jsonb_array_elements(d.item -> 'events') as ev(item)
    where jsonb_typeof(ev.item -> 'minutes') is distinct from 'number'
       or (ev.item ->> 'minutes')::integer not between 0 and 1440
       or (ev.item ? 'examId' and not exists (
         select 1 from jsonb_array_elements(new.exams) as e(item)
         where e.item -> 'id' = ev.item -> 'examId' and e.item -> 'date' = d.item -> 'date'
       ))
  ) then
    raise exception 'Invalid personal event' using errcode = '22023';
  end if;
  new.updated_at := clock_timestamp();
  return new;
exception when datetime_field_overflow or invalid_datetime_format then
  raise exception 'Invalid calendar date' using errcode = '22023';
end;
$$;
revoke all on function public.touch_study_settings() from public, anon, authenticated;
create trigger study_settings_updated_at before insert or update on public.study_settings
for each row execute function public.touch_study_settings();

create table public.study_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  draft_id text not null check (btrim(draft_id) <> ''),
  version integer not null check (version > 0),
  base_version integer,
  status text not null check (status in ('ACTIVE', 'SUPERSEDED')),
  start_date date not null,
  days_json jsonb not null check (jsonb_typeof(days_json) = 'array'),
  missions_json jsonb not null check (jsonb_typeof(missions_json) = 'array'),
  units_json jsonb not null check (jsonb_typeof(units_json) = 'array'),
  alternatives_json jsonb not null check (jsonb_typeof(alternatives_json) = 'array'),
  required_minutes bigint not null check (required_minutes >= 0),
  allocated_minutes bigint not null check (allocated_minutes >= 0),
  deficit_minutes bigint not null check (deficit_minutes >= 0),
  approved_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_id, version),
  check (base_version is not distinct from nullif(version - 1, 0)),
  check (required_minutes = allocated_minutes + deficit_minutes)
);

create unique index study_plans_one_active_per_user
  on public.study_plans (user_id) where status = 'ACTIVE';

alter table public.study_settings enable row level security;
alter table public.study_plans enable row level security;

-- Supabase의 기본 테이블 권한을 명시적으로 제한합니다. 계획 변경은 아래 두 RPC만 허용합니다.
revoke all on public.study_settings, public.study_plans from public, anon, authenticated;
grant select, insert, update on public.study_settings to authenticated;
grant select on public.study_plans to authenticated;

create policy settings_read_own on public.study_settings for select to authenticated
  using ((select auth.uid()) = user_id);
create policy settings_insert_own on public.study_settings for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy settings_update_own on public.study_settings for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy plans_read_own on public.study_plans for select to authenticated
  using ((select auth.uid()) = user_id);

-- 사용자 ID는 로그인 세션과의 일치 여부만 확인합니다. 실제 소유자는 항상 auth.uid()입니다.
create function public.approve_study_plan(p_user_id uuid, p_draft jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  active public.study_plans%rowtype;
  saved public.study_plans%rowtype;
  proposed jsonb := p_draft -> 'missions';
  previous_completed jsonb;
  proposed_completed jsonb;
begin
  if actor is null or actor is distinct from p_user_id then
    raise exception 'Study plan owner mismatch' using errcode = '42501';
  end if;

  if jsonb_typeof(p_draft) is distinct from 'object'
     or not (p_draft ? 'baseVersion')
     or jsonb_typeof(p_draft -> 'baseVersion') not in ('number', 'null')
     or jsonb_typeof(proposed) is distinct from 'array'
     or jsonb_typeof(p_draft -> 'days') is distinct from 'array'
     or jsonb_typeof(p_draft -> 'id') is distinct from 'string'
     or coalesce(p_draft ->> 'startDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    raise exception 'Invalid plan draft' using errcode = '22023';
  end if;

  -- 최초 승인 때는 ACTIVE 행이 없으므로, 같은 사용자의 첫 요청도 트랜잭션 단위로 직렬화합니다.
  perform pg_advisory_xact_lock(hashtextextended(actor::text, 0));
  select * into active from public.study_plans
    where user_id = actor and status = 'ACTIVE' for update;
  if active.version is distinct from (p_draft ->> 'baseVersion')::integer then
    raise exception 'Stale plan version' using errcode = '40001';
  end if;

  if exists (
    select 1 from jsonb_array_elements(proposed) as items(m)
    where jsonb_typeof(m) is distinct from 'object'
       or jsonb_typeof(m -> 'id') is distinct from 'string'
       or btrim(m ->> 'id') = ''
       or jsonb_typeof(m -> 'courseId') is distinct from 'string'
       or jsonb_typeof(m -> 'unitId') is distinct from 'string'
       or coalesce(btrim(m ->> 'courseId'), '') = ''
       or coalesce(btrim(m ->> 'unitId'), '') = ''
       or coalesce(m ->> 'scheduledDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or jsonb_typeof(m -> 'mission') is distinct from 'string'
       or coalesce(m ->> 'kind', '') not in ('CONCEPT_STUDY', 'PRACTICE', 'REVIEW', 'REMEDIATION')
       or coalesce(m ->> 'status', '') not in ('PENDING', 'COMPLETED')
       or jsonb_typeof(m -> 'estimatedMinutes') is distinct from 'number'
       or (m ->> 'estimatedMinutes')::integer not between 1 and 1440
       or (m ->> 'status' = 'PENDING' and (m -> 'completedAt') is distinct from 'null'::jsonb)
  ) or exists (
    select 1 from jsonb_array_elements(proposed) as items(m)
    group by m ->> 'id' having count(*) > 1
  ) then
    raise exception 'Invalid or duplicate mission' using errcode = '22023';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_draft -> 'days') as d(item)
      where coalesce(item ->> 'date', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
  ) then
    raise exception 'Invalid plan day' using errcode = '22023';
  end if;
  perform (m ->> 'scheduledDate')::date from jsonb_array_elements(proposed) as items(m);
  perform (item ->> 'date')::date from jsonb_array_elements(p_draft -> 'days') as d(item);

  -- 완료 토글은 버전을 올리지 않습니다. 초안 검토 중 바뀐 완료 기록도 잠금 안에서 확인합니다.
  select jsonb_agg(m order by m ->> 'id') into previous_completed
    from jsonb_array_elements(active.missions_json) as items(m) where m ->> 'status' = 'COMPLETED';
  select jsonb_agg(m order by m ->> 'id') into proposed_completed
    from jsonb_array_elements(proposed) as items(m) where m ->> 'status' = 'COMPLETED';
  if previous_completed is distinct from proposed_completed then
    raise exception 'Stale mission completion' using errcode = '40001';
  end if;

  update public.study_plans set status = 'SUPERSEDED'
    where user_id = actor and id = active.id and status = 'ACTIVE';

  insert into public.study_plans (
    user_id, draft_id, version, base_version, status, start_date, days_json,
    missions_json, units_json, alternatives_json, required_minutes, allocated_minutes, deficit_minutes
  ) values (
    actor, p_draft ->> 'id', coalesce(active.version, 0) + 1, active.version, 'ACTIVE',
    (p_draft ->> 'startDate')::date, p_draft -> 'days', proposed, p_draft -> 'units',
    p_draft -> 'alternatives', (p_draft ->> 'requiredMinutes')::bigint,
    (p_draft ->> 'allocatedMinutes')::bigint, (p_draft ->> 'deficitMinutes')::bigint
  ) returning * into saved;
  return to_jsonb(saved);
exception when datetime_field_overflow or invalid_datetime_format then
  raise exception 'Invalid plan date' using errcode = '22023';
end;
$$;

-- 변경할 미션만 최신 JSON에서 찾아 수정합니다. 같은 요청을 반복해도 완료 시각을 유지합니다.
create function public.set_study_mission_completion(
  p_user_id uuid, p_version integer, p_mission_id text, p_completed boolean
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  active public.study_plans%rowtype;
  mission jsonb;
  idx integer;
begin
  if actor is null or actor is distinct from p_user_id then
    raise exception 'Study plan owner mismatch' using errcode = '42501';
  end if;
  if p_completed is null or coalesce(btrim(p_mission_id), '') = '' then
    raise exception 'Invalid completion request' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(actor::text, 0));
  select * into active from public.study_plans
    where user_id = actor and status = 'ACTIVE' for update;
  if not found or active.version is distinct from p_version then
    raise exception 'Stale plan version' using errcode = '40001';
  end if;

  select m, ord - 1 into mission, idx
    from jsonb_array_elements(active.missions_json) with ordinality as items(m, ord)
    where m ->> 'id' = p_mission_id;
  if not found then
    raise exception 'Mission not found' using errcode = 'P0002';
  end if;
  if (mission ->> 'status' = 'COMPLETED') = p_completed then
    return to_jsonb(active);
  end if;

  mission := mission || jsonb_build_object(
    'status', case when p_completed then 'COMPLETED' else 'PENDING' end,
    'completedAt', case when p_completed then clock_timestamp() else null end
  );
  update public.study_plans set missions_json = jsonb_set(missions_json, array[idx::text], mission, false)
    where user_id = actor and id = active.id and status = 'ACTIVE'
    returning * into active;
  return to_jsonb(active);
end;
$$;

revoke all on function public.approve_study_plan(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.set_study_mission_completion(uuid, integer, text, boolean) from public, anon, authenticated;
grant execute on function public.approve_study_plan(uuid, jsonb) to authenticated;
grant execute on function public.set_study_mission_completion(uuid, integer, text, boolean) to authenticated;

commit;

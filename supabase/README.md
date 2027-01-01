# StudyLoop 통합 계획 저장

## SQL Editor 적용

1. Supabase 대시보드에서 대상 프로젝트를 확인하고 **SQL Editor → New query**를 열어요.
2. 아래 사전 조회를 실행해요. 네 칸이 모두 `NULL`이면 신규 설치할 수 있어요. 값이 있으면 기존 설치 상태를 먼저 확인하세요. 이 마이그레이션은 기존 객체를 덮어쓰지 않아요.

```sql
select
  to_regclass('public.study_settings') as settings_table,
  to_regclass('public.study_plans') as plans_table,
  to_regprocedure('public.approve_study_plan(uuid,jsonb)') as approve_rpc,
  to_regprocedure('public.set_study_mission_completion(uuid,integer,text,boolean)') as completion_rpc;
```

3. 새 쿼리에 [20270101090000_planner_storage.sql](migrations/20270101090000_planner_storage.sql) 전체를 복사해 한 번 실행하세요. 첫 `begin;`부터 마지막 `commit;`까지 같은 쿼리에 넣어요. 기존 `public.courses`는 변경하지 않아요.
4. 사전 조회를 다시 실행해 네 칸에 모두 이름이 표시되는지 확인해요. 아래 결과는 두 행 모두 `rls_enabled = true`여야 해요.

```sql
select relname, relrowsecurity as rls_enabled
from pg_class where oid in ('public.study_settings'::regclass, 'public.study_plans'::regclass);
```

5. 실제 계정 동작은 로그인된 클라이언트에서 확인해요. SQL Editor의 관리자 세션은 인증된 앱 사용자의 세션과 달라요. 수동 실행과 자동 마이그레이션으로 같은 파일을 두 번 적용하지 마세요.

## 5단계 화면 연결 예시

`userId`에는 인증 확인이 끝난 사용자 ID를 넣어요. 게스트로 확정된 경우에만 `null`을 전달해요. 계정 전환 시 이전 사용자의 상태와 요청 결과를 분리해요.

```ts
import { approveAndSavePlan, loadActivePlan, loadStudySettings,
  saveStudySettings, setMissionCompleted } from '@/lib/planStore';
import { optimizeStudyPlan, seoulDate } from '@/lib/planner';
import { toDailyTasksByCourse, toPlanningUnits } from '@/lib/plannerAdapter';

const [settings, currentPlan] = await Promise.all([
  loadStudySettings(userId),
  loadActivePlan(userId),
]);
// settings가 null이면 사용자가 먼저 하루 시간을 정하도록 안내해요.
// days에는 개인 일정이 없는 날도 blockedMinutes: 0으로 포함해요.
const saved = await saveStudySettings(userId, { dailyBaseMinutes, days, exams });
const draft = optimizeStudyPlan({
  id: crypto.randomUUID(), startDate: seoulDate(new Date()),
  units: toPlanningUnits(courses, currentPlan),
  days: saved.days, exams: saved.exams, currentPlan,
});

// 아래 두 호출은 각각 승인 버튼과 미션 체크박스에서만 실행해요.
const active = await approveAndSavePlan(userId, draft);
const next = await setMissionCompleted(userId, active.version, missionId, checked);
const tasksByCourse = toDailyTasksByCourse(courses, next, seoulDate(new Date()));
```

- 공통 시간은 분 단위의 `dailyBaseMinutes`예요. 저장 시 각 날짜의 `baseMinutes`를 이 값으로 맞춰요. 같은 시험을 개인 일정에 표시할 때는 `events[].examId`로 연결하고 `blockedMinutes`에 그 시험을 다시 더하지 않아요.
- 서버 계획은 사용자별 버전으로 식별해요. `StoredPlan.id`는 초안의 ID인 `draft_id`예요. 미션 갱신에는 `active.version`과 `active.missions[i].id`를 사용해요. 화면용 DailyTask로 계획 원본을 덮어쓰면 완료 시각을 잃을 수 있어요.
- 승인할 때 최신 버전과 완료 기록을 클라이언트와 DB에서 각각 검사해요. 충돌하거나 저장 결과가 불분명하면 `loadActivePlan`으로 최신본을 읽고 변경안을 다시 계산해요. 같은 미션의 반대 상태 요청은 마지막으로 처리된 값이 반영되므로 저장 중에는 해당 체크박스를 잠그는 편이 좋아요.
- 계정은 이전 버전을 SUPERSEDED로 보존해요. 게스트는 현재 기기의 설정과 최신 활성 계획만 저장해요. Web Locks 미지원 브라우저에서는 다른 탭 사이의 동시 쓰기를 보장하지 않아요. 계정 저장 오류는 게스트 저장으로 바뀌지 않아요.

## 검증 실행

Node.js 24에서 `node --test`로 저장 모듈과 엔진을 검사해요. 저장 모듈은 Supabase 클라이언트의 HTTP 응답과 브라우저 저장소를 모의해요.

별도 DB 검사는 Unix 환경에서 Node.js 24.4 이상, PostgreSQL 17의 `initdb`와 `pg_ctl`, 테스트 전용 Node 드라이버 `pg` 8을 사용해요. 다음은 실행 예시예요. 앱 의존성과 분리한 임시 경로에 드라이버를 준비해요.

```sh
tools_dir=$(mktemp -d)
npm install --prefix "$tools_dir" --ignore-scripts --no-audit --no-fund pg@8
NODE_PATH="$tools_dir/node_modules" node tests/postgres/planStore.integration.mjs
```

DB 검사는 관리자 권한이 없는 OS 사용자로 실행해요. 자체 임시 클러스터와 로컬 소켓만 사용하며 Supabase의 로그인 사용자 ID와 역할을 모의해요. 운영 DB 주소나 계정 키는 필요하지 않아요.

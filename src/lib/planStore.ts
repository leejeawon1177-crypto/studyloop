import { approvePlan } from './planner';
import type { DayBudget, Exam, PlanDraft, PlannedMission } from './planner';
import { toDayBudgets } from './plannerAdapter';
import { supabase } from './supabase';

export interface StudySettings {
  dailyBaseMinutes: number;
  days: readonly DayBudget[];
  exams: readonly Exam[];
}

export interface StoredSettings extends StudySettings {
  updatedAt: string;
}

export interface StoredPlan extends PlanDraft {
  version: number;
  status: 'ACTIVE';
  approvedAt: string;
}

const SETTINGS_KEY = 'studyloop_guest_settings_v1';
const ACTIVE_KEY = 'studyloop_guest_active_plan_v1';

function client(userId: string) {
  if (!userId.trim()) throw new Error('사용자 ID가 필요합니다.');
  if (!supabase) throw new Error('Supabase 연결 설정이 필요합니다.');
  return supabase;
}

function checkError(error: { code: string; message: string } | null) {
  if (!error) return;
  const message = error.code === '40001' || error.code === '23505'
    ? '활성 계획이나 완료 내역이 변경되었습니다. 최신 계획을 다시 불러오세요.'
    : error.code === '42501' ? '현재 계정의 학습계획 접근 권한을 확인하세요.'
    : error.code === 'P0002' ? '미션을 찾을 수 없습니다.'
    : '학습계획 데이터 처리에 실패했습니다.';
  throw Object.assign(new Error(message), { code: error.code });
}

function guestRead<T>(key: string): T | null {
  const raw = localStorage.getItem(key);
  if (raw === null) return null;
  const value = JSON.parse(raw);
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('기기에 저장된 학습 데이터 형식이 올바르지 않습니다.');
  }
  return value;
}

// 지원 브라우저에서는 다른 탭과도 직렬화한다. 잠금 미지원 시에도 읽기~쓰기는 동기 처리한다.
async function changeGuestPlan(change: (current: StoredPlan | null) => StoredPlan) {
  const write = async () => {
    const active = readGuestPlan();
    const next = change(active);
    if (next !== active) localStorage.setItem(ACTIVE_KEY, JSON.stringify(next));
    return next;
  };
  if (typeof navigator !== 'undefined' && navigator.locks) {
    return navigator.locks.request(ACTIVE_KEY, write);
  }
  return write();
}

function validDate(date: string) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const ms = Date.parse(date + 'T00:00:00Z');
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === date;
}

function isId(id: string) {
  return typeof id === 'string' && id.trim().length > 0;
}

function normalizeSettings(settings: StudySettings): StudySettings {
  const { dailyBaseMinutes, exams } = settings;
  const days = toDayBudgets(dailyBaseMinutes, settings.days);
  const examDates = new Map<string, string>();
  for (const exam of exams) {
    const minutes = exam.minutes ?? 120;
    if (!isId(exam.id) || !isId(exam.courseId) || examDates.has(exam.id) || !validDate(exam.date) ||
        !Number.isInteger(minutes) || minutes < 0 || minutes > 1440) {
      throw new Error('시험 정보 또는 차감 시간이 올바르지 않습니다.');
    }
    examDates.set(exam.id, exam.date);
  }
  for (const day of days) {
    for (const event of day.events ?? []) {
      if (event.minutes > 1440 || (event.examId !== undefined && examDates.get(event.examId) !== day.date)) {
        throw new Error('개인 일정 시간 또는 연결된 시험 정보를 확인하세요.');
      }
    }
  }
  return { dailyBaseMinutes, days, exams: exams.map(exam => ({ ...exam })) };
}

interface SettingsRow {
  daily_base_minutes: number;
  days: readonly DayBudget[];
  exams: readonly Exam[];
  updated_at: string;
}

function fromSettings(row: SettingsRow): StoredSettings {
  const settings = normalizeSettings({
    dailyBaseMinutes: row.daily_base_minutes, days: row.days, exams: row.exams,
  });
  return { ...settings, updatedAt: row.updated_at };
}

export async function loadStudySettings(userId: string | null): Promise<StoredSettings | null> {
  if (userId === null) {
    const row = guestRead<SettingsRow>(SETTINGS_KEY);
    return row && fromSettings(row);
  }
  const { data, error } = await client(userId).from('study_settings')
    .select('*').eq('user_id', userId).maybeSingle();
  checkError(error);
  return data ? fromSettings(data) : null;
}

export async function saveStudySettings(
  userId: string | null, settings: StudySettings,
): Promise<StoredSettings> {
  const { dailyBaseMinutes, days, exams } = normalizeSettings(settings);
  const row = { daily_base_minutes: dailyBaseMinutes, days, exams };
  if (userId === null) {
    const saved = { ...row, updated_at: new Date().toISOString() };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(saved));
    return fromSettings(saved);
  }
  const { data, error } = await client(userId).from('study_settings')
    .upsert({ user_id: userId, ...row }, { onConflict: 'user_id' }).select().single();
  checkError(error);
  return fromSettings(data);
}

interface PlanRow {
  user_id: string;
  draft_id: string;
  version: number;
  base_version: number | null;
  status: string;
  start_date: string;
  days_json: PlanDraft['days'];
  missions_json: PlannedMission[];
  units_json: PlanDraft['units'];
  alternatives_json: PlanDraft['alternatives'];
  required_minutes: number;
  allocated_minutes: number;
  deficit_minutes: number;
  approved_at: string;
}

function validatePlan(plan: PlanDraft) {
  const { requiredMinutes, allocatedMinutes, deficitMinutes } = plan;
  if (!isId(plan.id) || !validDate(plan.startDate) || !Array.isArray(plan.days) ||
      plan.days.some(d => !validDate(d.date)) || !Array.isArray(plan.units) ||
      !Array.isArray(plan.alternatives) || !Array.isArray(plan.missions) ||
      ![requiredMinutes, allocatedMinutes, deficitMinutes].every(n => Number.isSafeInteger(n) && n >= 0) ||
      requiredMinutes !== allocatedMinutes + deficitMinutes) {
    throw new Error('학습계획 형식 또는 배정 시간이 올바르지 않습니다.');
  }
  const ids = new Set<string>();
  for (const m of plan.missions) {
    if (!isId(m.id) || ids.has(m.id) || !isId(m.courseId) || !isId(m.unitId) ||
        !validDate(m.scheduledDate) || typeof m.mission !== 'string' ||
        !['CONCEPT_STUDY', 'PRACTICE', 'REVIEW', 'REMEDIATION'].includes(m.kind) ||
        !Number.isInteger(m.estimatedMinutes) || m.estimatedMinutes <= 0 || m.estimatedMinutes > 1440 ||
        !['PENDING', 'COMPLETED'].includes(m.status) ||
        (m.status === 'PENDING' ? m.completedAt !== null : !m.completedAt || !Number.isFinite(Date.parse(m.completedAt)))) {
      throw new Error('미션 정보 또는 완료 시각이 올바르지 않습니다.');
    }
    ids.add(m.id);
  }
}

function readGuestPlan(): StoredPlan | null {
  const plan = guestRead<StoredPlan>(ACTIVE_KEY);
  if (!plan) return null;
  if (!Number.isInteger(plan.version) || plan.version < 1 || plan.status !== 'ACTIVE') {
    throw new Error('기기에 저장된 활성 계획을 확인하세요.');
  }
  validatePlan(plan);
  return plan;
}

function fromPlan(row: PlanRow, userId: string): StoredPlan {
  if (!row || row.user_id !== userId || row.status !== 'ACTIVE' || !Number.isInteger(row.version) || row.version < 1) {
    throw new Error('현재 사용자의 활성 학습계획을 확인할 수 없습니다.');
  }
  const plan: StoredPlan = {
    id: row.draft_id, version: row.version, baseVersion: row.base_version,
    status: row.status, startDate: row.start_date, approvedAt: row.approved_at,
    days: row.days_json, missions: row.missions_json, units: row.units_json,
    alternatives: row.alternatives_json, requiredMinutes: row.required_minutes,
    allocatedMinutes: row.allocated_minutes, deficitMinutes: row.deficit_minutes,
  };
  validatePlan(plan);
  return plan;
}

export async function loadActivePlan(userId: string | null): Promise<StoredPlan | null> {
  if (userId === null) return readGuestPlan();
  const { data, error } = await client(userId).from('study_plans')
    .select('*').eq('user_id', userId).eq('status', 'ACTIVE').maybeSingle();
  checkError(error);
  return data ? fromPlan(data, userId) : null;
}

/** 먼저 엔진 규칙을 확인하고, 읽은 후 발생한 변경은 서버에서 잠금 안에 다시 검사한다. */
export async function approveAndSavePlan(
  userId: string | null, draft: PlanDraft,
): Promise<StoredPlan> {
  validatePlan(draft);
  if (userId === null) {
    return changeGuestPlan(current => ({
      ...approvePlan(draft, current), status: 'ACTIVE', approvedAt: new Date().toISOString(),
    }));
  }
  const current = await loadActivePlan(userId);
  approvePlan(draft, current);
  const { data, error } = await client(userId).rpc('approve_study_plan', {
    p_user_id: userId, p_draft: draft,
  });
  checkError(error);
  return fromPlan(data, userId);
}

/** 반전이 아닌 명시적 완료 여부를 보내 재시도해도 같은 상태와 최초 완료 시각을 유지한다. */
export async function setMissionCompleted(
  userId: string | null, version: number, missionId: string, completed: boolean,
): Promise<StoredPlan> {
  if (!Number.isSafeInteger(version) || version < 1 || !isId(missionId) || typeof completed !== 'boolean') {
    throw new Error('미션 갱신 요청을 확인하세요.');
  }
  if (userId === null) {
    return changeGuestPlan(current => {
      if (!current || current.version !== version) throw new Error('활성 계획 버전이 변경되었습니다.');
      const target = current.missions.find(m => m.id === missionId);
      if (!target) throw new Error('미션을 찾을 수 없습니다.');
      if ((target.status === 'COMPLETED') === completed) return current;
      target.status = completed ? 'COMPLETED' : 'PENDING';
      target.completedAt = completed ? new Date().toISOString() : null;
      return { ...current };
    });
  }
  const { data, error } = await client(userId).rpc('set_study_mission_completion', {
    p_user_id: userId, p_version: version, p_mission_id: missionId, p_completed: completed,
  });
  checkError(error);
  return fromPlan(data, userId);
}

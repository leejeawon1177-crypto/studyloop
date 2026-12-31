import { supabase } from '@/lib/supabase';
import type { AgentState } from '@/types/agent';

const GUEST_STORAGE_KEY = 'studyloop_guest_courses_v2';

export function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function getDefaultDate(daysFromNow = 10): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  return d.toISOString().split('T')[0];
}

export function createEmptyCourse(subject = '새 전공 과목'): AgentState {
  return {
    id: generateUuid(),
    subject,
    examDate: getDefaultDate(10),
    dailyHours: 2,
    examTrend: '',
    materialText: '',
    materialFileName: '',
    units: [],
    plan: [],
    streak: 0,
    lastStudiedDate: '',
    wrongNotes: [],
    tutorHistory: [],
    hintCount: 0,
    webhookUrl: '',
  };
}

export function createSampleCourse(): AgentState {
  return {
    id: generateUuid(),
    subject: '[샘플] 재료열역학 핵심 대비',
    examDate: getDefaultDate(7),
    dailyHours: 2,
    examTrend: '열역학 법칙 유도 40%, 자유에너지·상평형도 해석 및 계산 60%',
    materialText:
      '[p.1~5] 열역학 제1법칙(에너지 보존 dU = δq - δw)과 엔탈피(H = U + PV).\n' +
      '[p.6~12] 열역학 제2법칙과 엔트로피(dS >= δq/T), 카르노 사이클 및 비가역 과정의 엔트로피 생성.\n' +
      '[p.13~20] 깁스 자유에너지(G = H - TS), 화학포텐셜과 다성분계 상평형 조건(μ_i^α = μ_i^β), 클라우지우스-클라페이롱 식.',
    materialFileName: '',
    units: [
      {
        id: 'u1',
        title: '1장. 열역학 제1법칙과 엔탈피',
        importance: '중',
        difficulty: '하',
        keyConcepts: ['내부에너지', '엔탈피', '정압·정적 열용량'],
        mastery: 80,
        attempts: 5,
        correct: 4,
      },
      {
        id: 'u2',
        title: '2장. 엔트로피와 열역학 제2법칙',
        importance: '상',
        difficulty: '상',
        keyConcepts: ['가역·비가역 경로', '엔트로피 생성', '카르노 효율'],
        mastery: 45,
        attempts: 4,
        correct: 2,
      },
      {
        id: 'u3',
        title: '3장. 깁스 자유에너지와 상평형',
        importance: '상',
        difficulty: '상',
        keyConcepts: ['깁스 자유에너지', '화학포텐셜', '클라우지우스-클라페이롱 식'],
        mastery: 60,
        attempts: 3,
        correct: 2,
      },
    ],
    plan: [
      {
        id: 't1',
        dayOffset: 0,
        dateLabel: 'Day 1 (오늘)',
        unitId: 'u2',
        unitTitle: '2장. 엔트로피와 열역학 제2법칙',
        intensity: '집중',
        mission: '가역 경로 설정 원리 정리 및 Lv.1~2 기초·응용 퀴즈 3문항 풀이',
        estimatedMinutes: 50,
        completed: false,
      },
      {
        id: 't2',
        dayOffset: 1,
        dateLabel: 'Day 2',
        unitId: 'u3',
        unitTitle: '3장. 깁스 자유에너지와 상평형',
        intensity: '집중',
        mission: '상평형 조건 유도 과정 백지 복습 및 클라우지우스-클라페이롱 적용 문제',
        estimatedMinutes: 60,
        completed: false,
      },
    ],
    streak: 2,
    lastStudiedDate: '',
    wrongNotes: [
      {
        id: 'wn_sample_1',
        unitTitle: '2장. 엔트로피와 열역학 제2법칙',
        concept: '비가역 단열 팽창에서의 엔트로피 변화',
        question: '비가역 단열 과정에서 δq=0이므로 계의 엔트로피 변화 ΔS도 항상 0인가?',
        sourceRef: '강의자료 p.9 (상태함수로서의 엔트로피)',
        createdAt: new Date().toLocaleDateString(),
      },
    ],
    tutorHistory: [],
    hintCount: 1,
    webhookUrl: '',
  };
}

interface CourseRow {
  id: string;
  user_id: string;
  subject: string;
  exam_date: string;
  daily_hours: number;
  exam_trend: string;
  material_text: string;
  material_file_name: string;
  units: AgentState['units'];
  plan: AgentState['plan'];
  streak: number;
  last_studied_date: string;
  wrong_notes: AgentState['wrongNotes'];
  tutor_history: AgentState['tutorHistory'];
  hint_count: number;
  webhook_url: string;
}

function rowToState(row: CourseRow): AgentState {
  return {
    id: row.id,
    subject: row.subject,
    examDate: row.exam_date,
    dailyHours: Number(row.daily_hours) || 2,
    examTrend: row.exam_trend || '',
    materialText: row.material_text || '',
    materialFileName: row.material_file_name || '',
    units: Array.isArray(row.units) ? row.units : [],
    plan: Array.isArray(row.plan) ? row.plan : [],
    streak: Number(row.streak) || 0,
    lastStudiedDate: row.last_studied_date || '',
    wrongNotes: Array.isArray(row.wrong_notes) ? row.wrong_notes : [],
    tutorHistory: Array.isArray(row.tutor_history) ? row.tutor_history : [],
    hintCount: Number(row.hint_count) || 0,
    webhookUrl: row.webhook_url || '',
  };
}

export async function loadCourses(userId: string | null): Promise<AgentState[]> {
  if (userId && supabase) {
    const { data, error } = await supabase
      .from('courses')
      .select('*')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false });

    if (error) throw new Error(error.message);
    if (data && data.length > 0) {
      return (data as CourseRow[]).map(rowToState);
    }
    return [];
  }

  try {
    const raw = localStorage.getItem(GUEST_STORAGE_KEY);
    if (!raw) return [createSampleCourse()];
    const parsed = JSON.parse(raw) as AgentState[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : [createSampleCourse()];
  } catch {
    return [createSampleCourse()];
  }
}

export async function saveCourse(
  course: AgentState,
  userId: string | null,
  allGuestCourses?: AgentState[]
): Promise<void> {
  if (userId && supabase) {
    const payload = {
      id: course.id,
      user_id: userId,
      subject: course.subject || '새 전공 과목',
      exam_date: course.examDate,
      daily_hours: course.dailyHours,
      exam_trend: course.examTrend,
      material_text: course.materialText,
      material_file_name: course.materialFileName,
      units: course.units,
      plan: course.plan,
      streak: course.streak,
      last_studied_date: course.lastStudiedDate,
      wrong_notes: course.wrongNotes,
      tutor_history: course.tutorHistory,
      hint_count: course.hintCount,
      webhook_url: course.webhookUrl,
      updated_at: new Date().toISOString(),
    };
    const { error } = await supabase
      .from('courses')
      .upsert(payload, { onConflict: 'id' });
    if (error) throw new Error(error.message);
    return;
  }

  if (allGuestCourses) {
    try {
      localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(allGuestCourses));
    } catch {
      // localStorage 용량 초과 시 무시
    }
  }
}

export async function deleteCourse(
  courseId: string,
  userId: string | null,
  remainingGuestCourses?: AgentState[]
): Promise<void> {
  if (userId && supabase) {
    const { error } = await supabase
      .from('courses')
      .delete()
      .eq('id', courseId)
      .eq('user_id', userId);
    if (error) throw new Error(error.message);
    return;
  }

  if (remainingGuestCourses) {
    localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(remainingGuestCourses));
  }
}
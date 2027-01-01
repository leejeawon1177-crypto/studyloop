'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import AuthModal from '@/components/AuthModal';
import MathText from '@/components/MathText';
import MobileBottomNav from '@/components/MobileBottomNav';
import {
  buildPlannerMetadata,
  buildPlanningDays,
  DailyBudgetSettingsCard,
  makeUnitCompositeKey,
  PlanDraftReviewCard,
  ReplanDiffModal,
  syncExamsWithCourses,
  type PlanAlternative,
  type PlannerStrategy,
} from '@/components/planner';
import ChunkyButton from '@/components/ui/ChunkyButton';
import QuizFeedbackBar from '@/components/ui/QuizFeedbackBar';
import StudyCard from '@/components/ui/StudyCard';
import StudyProgressBar from '@/components/ui/StudyProgressBar';
import { supabase } from '@/lib/supabase';
import {
  createEmptyCourse,
  createSampleCourse,
  deleteCourse,
  generateUuid,
  getDefaultDate,
  loadCourses,
  saveCourse,
} from '@/lib/courseStore';
import {
  optimizeStudyPlan,
  seoulDate,
  type DayBudget,
  type Exam,
  type PlanDraft,
} from '@/lib/planner';
import { toDailyTasksByCourse, toPlanningUnits } from '@/lib/plannerAdapter';
import {
  approveAndSavePlan,
  loadActivePlan,
  loadStudySettings,
  saveStudySettings,
  setMissionCompleted,
  type StoredPlan,
} from '@/lib/planStore';
import type {
  AgentState,
  DailyTask,
  Intensity,
  Level3,
  QuizQuestion,
  UnitItem,
} from '@/types/agent';

type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export default function StudyLoopPage() {
  const [courses, setCourses] = useState<AgentState[]>([]);
  const [activeCourseId, setActiveCourseId] = useState<string>('');
  const [hydrated, setHydrated] = useState(false);
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);

  // 하단 탭과 본문 버튼으로 이동할 때 새 단계의 시작 부분을 보여 줍니다.
  useEffect(() => {
    if (window.matchMedia('(width < 48rem)').matches) window.scrollTo(0, 0);
  }, [step]);

  // Supabase 인증 및 저장 상태
  const [user, setUser] = useState<User | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [dirtyVersion, setDirtyVersion] = useState(0);

  // PDF base64는 용량 초과 방지를 위해 메모리에만 보관
  const [pdfBase64, setPdfBase64] = useState<string>('');
  const [loading, setLoading] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [statusMsg, setStatusMsg] = useState<string>('');

  // Step 3 튜터 / 퀴즈용 로컬 상태
  const [tutorInput, setTutorInput] = useState('');
  const [selectedUnitId, setSelectedUnitId] = useState('');
  const [quizLevel, setQuizLevel] = useState<1 | 2 | 3>(1);
  const [currentQuiz, setCurrentQuiz] = useState<QuizQuestion | null>(null);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [quizSubmitted, setQuizSubmitted] = useState(false);

  // Step 5 재계획 제안 미리보기 (기존 단일 과목 하위 호환용)
  const [proposedPlan, setProposedPlan] = useState<DailyTask[] | null>(null);
  const [replanSummary, setReplanSummary] = useState('');
  const [todayIso, setTodayIso] = useState('');

  // 다중 과목 통합 학습계획 (planner.ts + plannerAdapter.ts + planStore.ts) 상태
  const [dailyBaseMinutes, setDailyBaseMinutes] = useState<number>(180);
  const [plannerDays, setPlannerDays] = useState<DayBudget[]>([]);
  const [customExams, setCustomExams] = useState<Exam[]>([]);
  const [hasSavedSettings, setHasSavedSettings] = useState<boolean>(false);
  const [activePlan, setActivePlan] = useState<StoredPlan | null>(null);
  const [planDraft, setPlanDraft] = useState<PlanDraft | null>(null);
  const [plannerStrategy, setPlannerStrategy] = useState<PlannerStrategy>('BALANCED');
  const [excludedUnitKeys, setExcludedUnitKeys] = useState<string[]>([]);
  const [plannerNotice, setPlannerNotice] = useState<string>('');
  const [diffModalOpen, setDiffModalOpen] = useState<boolean>(false);
  const [planActionBusy, setPlanActionBusy] = useState<boolean>(false);
  const [busyMissionIds, setBusyMissionIds] = useState<Record<string, boolean>>({});
  const [todayViewScope, setTodayViewScope] = useState<'course' | 'all'>('course');

  const lastLoadedUserKeyRef = useRef<string>('__INIT__');
  const loadRequestSeqRef = useRef<number>(0);
  const lastEditedCourseIdRef = useRef<string>('');
  const coursesRef = useRef<AgentState[]>(courses);
  coursesRef.current = courses;

  const activeCourse = useMemo<AgentState | null>(() => {
    if (courses.length === 0) return null;
    return courses.find((c) => c.id === activeCourseId) ?? courses[0];
  }, [courses, activeCourseId]);

  const updateActiveCourse = useCallback(
    (updater: (prev: AgentState) => AgentState) => {
      setCourses((prevCourses) => {
        const targetId =
          prevCourses.find((c) => c.id === activeCourseId)?.id ?? prevCourses[0]?.id;
        if (!targetId) return prevCourses;
        lastEditedCourseIdRef.current = targetId;
        return prevCourses.map((c) => (c.id === targetId ? updater(c) : c));
      });
      setDirtyVersion((v) => v + 1);
    },
    [activeCourseId]
  );

  const syncCoursesForUser = useCallback(async (nextUser: User | null) => {
    const userKey = nextUser ? nextUser.id : '__GUEST__';
    if (lastLoadedUserKeyRef.current === userKey) return;
    lastLoadedUserKeyRef.current = userKey;
    const seq = ++loadRequestSeqRef.current;
    const resolvedUserId = nextUser ? nextUser.id : null;

    setUser(nextUser);
    setErrorMsg('');
    setPlannerNotice('');
    setPlanDraft(null);
    setDiffModalOpen(false);
    setExcludedUnitKeys([]);
    setPlannerStrategy('BALANCED');
    setBusyMissionIds({});

    try {
      let loaded = await loadCourses(resolvedUserId);
      if (loadRequestSeqRef.current !== seq) return;

      if (loaded.length === 0) {
        const sample = createSampleCourse();
        loaded = [sample];
        if (nextUser) {
          await saveCourse(sample, nextUser.id);
        } else {
          await saveCourse(sample, null, loaded);
        }
        if (loadRequestSeqRef.current !== seq) return;
      }

      setCourses(loaded);
      setActiveCourseId(loaded[0].id);
      setSelectedUnitId(loaded[0].units[0]?.id || '');
      setPdfBase64('');
      setCurrentQuiz(null);
      setSelectedOption(null);
      setQuizSubmitted(false);
      setProposedPlan(null);
      setReplanSummary('');
      setSaveStatus('saved');

      // 통합 학습계획 설정 및 활성 계획 조회 (계정 오류 시 게스트로 폴백하지 않음)
      try {
        const [storedSettings, storedPlan] = await Promise.all([
          loadStudySettings(resolvedUserId),
          loadActivePlan(resolvedUserId),
        ]);
        if (loadRequestSeqRef.current !== seq) return;

        if (storedSettings) {
          setDailyBaseMinutes(storedSettings.dailyBaseMinutes);
          setPlannerDays([...storedSettings.days]);
          setCustomExams([...storedSettings.exams]);
          setHasSavedSettings(true);
        } else {
          setDailyBaseMinutes(180);
          setPlannerDays([]);
          setCustomExams([]);
          setHasSavedSettings(false);
        }
        setActivePlan(storedPlan);
      } catch (plannerError) {
        if (loadRequestSeqRef.current !== seq) return;
        setActivePlan(null);
        setHasSavedSettings(false);
        setPlannerDays([]);
        setCustomExams([]);
        setPlannerNotice(
          plannerError instanceof Error
            ? `통합 학습계획 불러오기 안내: ${plannerError.message}`
            : '통합 학습계획 저장소를 아직 불러오지 못했습니다.'
        );
      }
    } catch (e) {
      if (loadRequestSeqRef.current !== seq) return;
      const fallback = [createSampleCourse()];
      setCourses(fallback);
      setActiveCourseId(fallback[0].id);
      setSelectedUnitId(fallback[0].units[0]?.id || '');
      setActivePlan(null);
      setErrorMsg(
        e instanceof Error
          ? `과목 불러오기 오류: ${e.message}`
          : '과목 데이터를 불러오지 못했습니다.'
      );
    } finally {
      if (loadRequestSeqRef.current === seq) {
        setHydrated(true);
      }
    }
  }, []);

  // 초기 세션 확인 및 Supabase Auth 구독
  useEffect(() => {
    setTodayIso(seoulDate(new Date()));

    if (!supabase) {
      void syncCoursesForUser(null);
      return;
    }

    let active = true;

    supabase.auth
      .getUser()
      .then(({ data }) => {
        if (active) {
          void syncCoursesForUser(data.user ?? null);
        }
      })
      .catch(() => {
        if (active) {
          void syncCoursesForUser(null);
        }
      });

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) {
        void syncCoursesForUser(session?.user ?? null);
      }
    });

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, [syncCoursesForUser]);

  // 상태 변경 시 800ms 디바운스 자동 저장
  useEffect(() => {
    if (!hydrated || dirtyVersion === 0) return;

    setSaveStatus('saving');
    const timer = window.setTimeout(async () => {
      const snapshot = coursesRef.current;
      const target =
        snapshot.find((c) => c.id === lastEditedCourseIdRef.current) ??
        snapshot.find((c) => c.id === activeCourseId) ??
        snapshot[0];
      if (!target) return;

      try {
        await saveCourse(target, user?.id ?? null, snapshot);
        setSaveStatus('saved');
      } catch (e) {
        setSaveStatus('error');
        setErrorMsg(
          e instanceof Error ? `자동 저장 실패: ${e.message}` : '자동 저장 중 오류가 발생했습니다.'
        );
      }
    }, 800);

    return () => window.clearTimeout(timer);
  }, [dirtyVersion, hydrated, user, activeCourseId]);

  const { courseMetas, unitMetas } = useMemo(
    () => buildPlannerMetadata(courses),
    [courses]
  );

  const syncedExams = useMemo(
    () => syncExamsWithCourses(courses, customExams),
    [courses, customExams]
  );

  const projectionResult = useMemo(() => {
    if (!activePlan || !todayIso) return { map: null as Map<string, DailyTask[]> | null, error: '' };
    try {
      return {
        map: toDailyTasksByCourse(courses, activePlan, todayIso),
        error: '',
      };
    } catch (e) {
      return {
        map: null as Map<string, DailyTask[]> | null,
        error:
          e instanceof Error
            ? `${e.message} (과목·단원이 변경되었다면 5단계에서 통합 재계획을 실행해 주세요.)`
            : '승인된 통합 계획을 현재 과목 목록에 반영할 수 없습니다.',
      };
    }
  }, [courses, activePlan, todayIso]);

  const displayedCourseTasks = useMemo<DailyTask[]>(() => {
    if (!activeCourse) return [];
    if (projectionResult.map) {
      return projectionResult.map.get(activeCourse.id) ?? [];
    }
    return activeCourse.plan;
  }, [activeCourse, projectionResult.map]);

  const todayAllMissions = useMemo(() => {
    if (!activePlan || !todayIso) return [];
    return activePlan.missions.filter(
      (m) => m.scheduledDate === todayIso && m.status !== 'MISSED' && m.status !== 'SKIPPED'
    );
  }, [activePlan, todayIso]);

  const daysLeft = useMemo(() => {
    if (!activeCourse?.examDate || !todayIso) return 7;
    const [ty, tm, td] = todayIso.split('-').map(Number);
    const [ey, em, ed] = activeCourse.examDate.split('-').map(Number);
    if (![ty, tm, td, ey, em, ed].every((n) => Number.isFinite(n))) return 7;
    const diff = Math.ceil(
      (Date.UTC(ey, em - 1, ed) - Date.UTC(ty, tm - 1, td)) / (1000 * 60 * 60 * 24)
    );
    return Math.max(1, diff);
  }, [activeCourse?.examDate, todayIso]);

  const avgMastery = useMemo(() => {
    if (!activeCourse || activeCourse.units.length === 0) return 0;
    const sum = activeCourse.units.reduce((acc, u) => acc + u.mastery, 0);
    return Math.round(sum / activeCourse.units.length);
  }, [activeCourse]);

  const todayTasks = useMemo(
    () => displayedCourseTasks.filter((t) => t.dayOffset === 0),
    [displayedCourseTasks]
  );

  const weakUnits = useMemo(
    () => (activeCourse ? activeCourse.units.filter((u) => u.mastery < 70) : []),
    [activeCourse]
  );

  const todayCompletedCount = useMemo(
    () => todayTasks.filter((t) => t.completed).length,
    [todayTasks]
  );

  const totalCompletedCount = useMemo(
    () => displayedCourseTasks.filter((t) => t.completed).length,
    [displayedCourseTasks]
  );

  // 과목 전환
  const handleSelectCourse = (nextId: string) => {
    setActiveCourseId(nextId);
    const found = courses.find((c) => c.id === nextId);
    setSelectedUnitId(found?.units[0]?.id || '');
    setPdfBase64('');
    setCurrentQuiz(null);
    setSelectedOption(null);
    setQuizSubmitted(false);
    setProposedPlan(null);
    setReplanSummary('');
    setErrorMsg('');
    setStatusMsg('');
  };

  // + 새 과목 추가
  const handleAddCourse = async () => {
    const nextCourse = createEmptyCourse(`새 전공 과목 ${courses.length + 1}`);
    const nextCourses = [nextCourse, ...courses];
    setCourses(nextCourses);
    setActiveCourseId(nextCourse.id);
    setSelectedUnitId('');
    setPdfBase64('');
    setCurrentQuiz(null);
    setProposedPlan(null);
    setStep(1);
    setSaveStatus('saving');

    try {
      await saveCourse(nextCourse, user?.id ?? null, nextCourses);
      setSaveStatus('saved');
      setStatusMsg('새 과목이 추가되었습니다. 과목명과 자료를 입력해 주세요.');
    } catch (e) {
      setSaveStatus('error');
      setErrorMsg(e instanceof Error ? e.message : '과목 생성 저장 실패');
    }
  };

  // 현재 과목 삭제
  const handleDeleteCurrentCourse = async () => {
    if (!activeCourse) return;
    if (!window.confirm(`'${activeCourse.subject || '현재 과목'}'을(를) 삭제하시겠습니까?`)) {
      return;
    }

    const remaining = courses.filter((c) => c.id !== activeCourse.id);
    let nextCourses = remaining;
    let createdFallback: AgentState | null = null;

    if (nextCourses.length === 0) {
      createdFallback = createEmptyCourse('새 전공 과목');
      nextCourses = [createdFallback];
    }

    setCourses(nextCourses);
    setActiveCourseId(nextCourses[0].id);
    setSelectedUnitId(nextCourses[0].units[0]?.id || '');
    setPdfBase64('');
    setCurrentQuiz(null);
    setProposedPlan(null);
    setSaveStatus('saving');

    try {
      await deleteCourse(activeCourse.id, user?.id ?? null, nextCourses);
      if (createdFallback && user) {
        await saveCourse(createdFallback, user.id);
      }
      setSaveStatus('saved');
      setStatusMsg('과목이 삭제되었습니다.');
    } catch (e) {
      setSaveStatus('error');
      setErrorMsg(e instanceof Error ? e.message : '과목 삭제 중 오류가 발생했습니다.');
    }
  };

  // 현재 과목 내용만 초기화
  const handleResetCurrentCourse = () => {
    if (!activeCourse) return;
    if (!window.confirm('현재 선택된 과목의 단원·계획·오답노트를 초기화하시겠습니까?')) {
      return;
    }
    updateActiveCourse((prev) => ({
      ...prev,
      examDate: getDefaultDate(10),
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
    }));
    setPdfBase64('');
    setCurrentQuiz(null);
    setProposedPlan(null);
    setStep(1);
    setStatusMsg('현재 과목이 초기화되었습니다.');
  };

  // 로그아웃
  const handleLogout = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setStatusMsg('로그아웃되어 게스트 모드로 전환되었습니다.');
  };

  const callApi = async <T,>(payload: Record<string, unknown>, label: string): Promise<T | null> => {
    setErrorMsg('');
    setStatusMsg('');
    setLoading(label);
    try {
      const res = await fetch('/api/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || '요청 처리 중 오류가 발생했습니다.');
      }
      return data as T;
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : '알 수 없는 오류');
      return null;
    } finally {
      setLoading('');
    }
  };

  // PDF 업로드 핸들러 (Vercel 4.5MB 제한 고려해 3.5MB 제한)
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== 'application/pdf') {
      setErrorMsg('PDF 파일만 업로드할 수 있습니다. 일반 텍스트는 아래 입력창에 붙여넣어 주세요.');
      return;
    }
    if (file.size > 3.5 * 1024 * 1024) {
      setErrorMsg('PDF 크기는 3.5MB 이하만 지원합니다. 핵심 페이지만 분할하거나 텍스트를 붙여넣어 주세요.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      setPdfBase64(base64);
      updateActiveCourse((prev) => ({ ...prev, materialFileName: file.name }));
      setErrorMsg('');
      setStatusMsg(`PDF 파일(${file.name})이 메모리에 로드되었습니다. 아래 분석 버튼을 누르면 핵심 요약이 자동 저장됩니다.`);
    };
    reader.readAsDataURL(file);
  };

  // STEP 1: AI 자료 분석
  const handleAnalyzeGoal = async () => {
    if (!activeCourse) return;
    if (!activeCourse.subject.trim()) {
      setErrorMsg('과목명을 입력해 주세요.');
      return;
    }
    if (!activeCourse.materialText.trim() && !pdfBase64) {
      setErrorMsg('PDF 파일을 업로드하거나 강의자료 텍스트를 입력해 주세요.');
      return;
    }

    const data = await callApi<{ units: UnitItem[]; extractedNotes?: string }>(
      {
        action: 'analyze_goal',
        subject: activeCourse.subject,
        examTrend: activeCourse.examTrend,
        materialText: activeCourse.materialText,
        pdfBase64: pdfBase64 || undefined,
      },
      '강의자료 분석 및 단원 구조화 중...'
    );

    if (data?.units) {
      const autoNotes =
        data.extractedNotes && !activeCourse.materialText.trim() ? data.extractedNotes : null;

      updateActiveCourse((prev) => ({
        ...prev,
        units: data.units,
        materialText: autoNotes ?? prev.materialText,
      }));
      if (data.units[0]) setSelectedUnitId(data.units[0].id);
      setStatusMsg(
        autoNotes
          ? '단원 추출과 PDF 핵심 개념 요약 저장이 완료되었습니다. 새로고침 후에도 튜터·퀴즈에 계속 활용됩니다.'
          : '단원 추출이 완료되었습니다. 아래에서 중요도·구성을 검토한 뒤 확정하세요.'
      );
    }
  };

  // STEP 1 사용자 검토: 단원 중요도 수정 / 삭제
  const updateUnitImportance = (id: string, importance: Level3) => {
    updateActiveCourse((prev) => ({
      ...prev,
      units: prev.units.map((u) => (u.id === id ? { ...u, importance } : u)),
    }));
  };

  const removeUnit = (id: string) => {
    updateActiveCourse((prev) => ({
      ...prev,
      units: prev.units.filter((u) => u.id !== id),
    }));
  };

  // 다중 과목 통합 학습계획: 최신 활성 계획 재조회
  const handleRefreshActivePlan = async (): Promise<StoredPlan | null> => {
    const resolvedUserId = user?.id ?? null;
    try {
      const latest = await loadActivePlan(resolvedUserId);
      setActivePlan(latest);
      setPlannerNotice('');
      return latest;
    } catch (e) {
      const message =
        e instanceof Error ? e.message : '최신 학습계획을 불러오지 못했습니다.';
      setPlannerNotice(`통합 학습계획 조회 오류: ${message}`);
      return activePlan;
    }
  };

  // 다중 과목 통합 학습계획: 설정 저장 + 엔진 초안 계산
  const handleCalculateIntegratedDraft = async (options?: {
    strategyOverride?: PlannerStrategy;
    dailyBaseOverride?: number;
    daysOverride?: DayBudget[];
    examsOverride?: Exam[];
    excludedOverride?: string[];
    isReplan?: boolean;
  }) => {
    const resolvedUserId = user?.id ?? null;
    const startDate = todayIso || seoulDate(new Date());
    const targetBase = options?.dailyBaseOverride ?? dailyBaseMinutes;
    const targetDays = options?.daysOverride ?? plannerDays;
    const targetExams = options?.examsOverride ?? syncedExams;
    const targetStrategy = options?.strategyOverride ?? plannerStrategy;
    const targetExcluded = options?.excludedOverride ?? excludedUnitKeys;

    setErrorMsg('');
    setStatusMsg('');
    setPlannerNotice('');
    setPlanActionBusy(true);

    try {
      // 승인 전 최신 활성 계획 기준으로 계산해 동시성/완료 이력 불일치를 줄임
      let latestPlan = activePlan;
      try {
        latestPlan = await loadActivePlan(resolvedUserId);
        setActivePlan(latestPlan);
      } catch {
        // 아직 마이그레이션 미적용 등 조회 실패 시 현재 상태 유지 후 저장 단계에서 명확히 안내
      }

      const fullDays = buildPlanningDays(
        startDate,
        courses,
        targetDays,
        targetBase,
        targetExams
      );

      const savedSettings = await saveStudySettings(resolvedUserId, {
        dailyBaseMinutes: targetBase,
        days: fullDays,
        exams: targetExams,
      });

      setDailyBaseMinutes(savedSettings.dailyBaseMinutes);
      setPlannerDays([...savedSettings.days]);
      setCustomExams([...savedSettings.exams]);
      setHasSavedSettings(true);
      setPlannerStrategy(targetStrategy);
      setExcludedUnitKeys(targetExcluded);

      const excludedSet = new Set(targetExcluded);
      const allUnits = toPlanningUnits(courses, latestPlan);
      const unitsForPlan = allUnits.filter(
        (u) => !excludedSet.has(makeUnitCompositeKey(u.courseId, u.unitId))
      );

      if (unitsForPlan.length === 0) {
        setErrorMsg(
          allUnits.length === 0
            ? '계획에 포함할 단원이 없습니다. 1단계에서 과목별 단원을 먼저 확정해 주세요.'
            : '모든 단원이 범위에서 제외되었습니다. 제외된 단원을 복원한 뒤 다시 계산해 주세요.'
        );
        return;
      }

      const draft = optimizeStudyPlan({
        id: generateUuid(),
        startDate,
        units: unitsForPlan,
        days: savedSettings.days,
        exams: savedSettings.exams,
        currentPlan: latestPlan,
        strategy: targetStrategy,
      });

      setPlanDraft(draft);
      setStatusMsg(
        options?.isReplan
          ? '완료 이력을 보존한 다중 과목 동적 재계획 초안이 계산되었습니다. 변경 비교를 확인한 뒤 승인하세요.'
          : draft.deficitMinutes > 0
            ? `통합 학습계획 초안이 계산되었습니다. 가용 시간이 ${draft.deficitMinutes}분 부족하므로 대안 3종을 검토해 보세요.`
            : '다중 과목 통합 학습계획 초안이 계산되었습니다. 미리보기를 확인한 뒤 승인하세요.'
      );
    } catch (e) {
      setErrorMsg(
        e instanceof Error
          ? `통합 학습계획 계산 오류: ${e.message}`
          : '통합 학습계획 계산 중 오류가 발생했습니다.'
      );
    } finally {
      setPlanActionBusy(false);
    }
  };

  // 시간 부족 시 대안 3종 적용
  const handleApplyShortageAlternative = (alternative: PlanAlternative) => {
    if (alternative.kind === 'HIGH_PRIORITY_FOCUS') {
      void handleCalculateIntegratedDraft({
        strategyOverride: 'HIGH_PRIORITY_FOCUS',
        isReplan: step === 5,
      });
      return;
    }

    if (alternative.kind === 'INCREASE_BUDGET') {
      const nextBase = Math.min(1440, dailyBaseMinutes + alternative.extraMinutesPerDay);
      void handleCalculateIntegratedDraft({
        dailyBaseOverride: nextBase,
        isReplan: step === 5,
      });
      return;
    }

    if (alternative.kind === 'TRIM_SCOPE') {
      const nextExcluded = Array.from(
        new Set([
          ...excludedUnitKeys,
          ...alternative.units.map((u) => makeUnitCompositeKey(u.courseId, u.unitId)),
        ])
      );
      void handleCalculateIntegratedDraft({
        excludedOverride: nextExcluded,
        isReplan: step === 5,
      });
    }
  };

  // 통합 학습계획 초안 승인 (원자적 RPC / 게스트 잠금 저장)
  const handleApproveIntegratedPlan = async (draftToApprove: PlanDraft) => {
    const resolvedUserId = user?.id ?? null;
    setErrorMsg('');
    setStatusMsg('');
    setPlanActionBusy(true);

    try {
      const approved = await approveAndSavePlan(resolvedUserId, draftToApprove);
      setActivePlan(approved);
      setPlanDraft(null);
      setDiffModalOpen(false);
      setExcludedUnitKeys([]);
      setPlannerNotice('');
      setStatusMsg(
        `통합 학습계획 v${approved.version}이 승인되어 전체 과목 일정에 반영되었습니다.`
      );
      setStep(3);
    } catch (e) {
      const message =
        e instanceof Error ? e.message : '학습계획 승인 저장 중 오류가 발생했습니다.';
      setErrorMsg(message);
      await handleRefreshActivePlan();
    } finally {
      setPlanActionBusy(false);
    }
  };

  const handleRejectIntegratedDraft = () => {
    setPlanDraft(null);
    setDiffModalOpen(false);
    setStatusMsg('통합 학습계획 초안을 취소했습니다.');
  };

  // 통합 계획 미션 완료/해제 (저장 중 체크박스 잠금 + 완료 시 스트릭 갱신)
  const handleToggleIntegratedMission = async (missionId: string, nextCompleted: boolean) => {
    if (!activePlan || busyMissionIds[missionId]) return;
    const resolvedUserId = user?.id ?? null;
    const todayStr = todayIso || seoulDate(new Date());

    setErrorMsg('');
    setBusyMissionIds((prev) => ({ ...prev, [missionId]: true }));

    try {
      const updated = await setMissionCompleted(
        resolvedUserId,
        activePlan.version,
        missionId,
        nextCompleted
      );
      setActivePlan(updated);

      if (nextCompleted) {
        updateActiveCourse((prev) => {
          if (prev.lastStudiedDate === todayStr) return prev;
          const yesterdayStr = seoulDate(new Date(Date.now() - 86_400_000));
          const nextStreak =
            prev.lastStudiedDate === yesterdayStr
              ? prev.streak + 1
              : Math.max(1, prev.streak + 1);
          return {
            ...prev,
            streak: nextStreak,
            lastStudiedDate: todayStr,
          };
        });
      }
    } catch (e) {
      setErrorMsg(
        e instanceof Error ? e.message : '미션 완료 상태를 저장하지 못했습니다.'
      );
      await handleRefreshActivePlan();
    } finally {
      setBusyMissionIds((prev) => {
        const next = { ...prev };
        delete next[missionId];
        return next;
      });
    }
  };

  // STEP 2: 기존 단일 과목 AI 로드맵 생성 (하위 호환)
  const handleGeneratePlan = async () => {
    if (!activeCourse) return;
    if (activeCourse.units.length === 0) {
      setErrorMsg('먼저 1단계에서 단원을 추출·확정해 주세요.');
      return;
    }

    const data = await callApi<{ plan: DailyTask[] }>(
      {
        action: 'generate_plan',
        subject: activeCourse.subject,
        daysLeft,
        dailyHours: activeCourse.dailyHours,
        examTrend: activeCourse.examTrend,
        units: activeCourse.units,
      },
      '맞춤형 시험 로드맵 수립 중...'
    );

    if (data?.plan) {
      updateActiveCourse((prev) => ({ ...prev, plan: data.plan }));
      setStatusMsg('단일 과목 AI 로드맵이 생성되었습니다.');
    }
  };

  const updateTaskIntensity = (id: string, intensity: Intensity) => {
    updateActiveCourse((prev) => ({
      ...prev,
      plan: prev.plan.map((t) => (t.id === id ? { ...t, intensity } : t)),
    }));
  };

  // STEP 3-1: 일일 미션 체크 + Streak 갱신 (통합 계획 우선, 미승인 시 기존 과목 계획 사용)
  const toggleTaskComplete = (id: string) => {
    if (activePlan) {
      const targetMission = activePlan.missions.find((m) => m.id === id);
      if (targetMission) {
        void handleToggleIntegratedMission(id, targetMission.status !== 'COMPLETED');
        return;
      }
    }

    const todayStr = todayIso || seoulDate(new Date());
    updateActiveCourse((prev) => {
      const updatedPlan = prev.plan.map((t) =>
        t.id === id ? { ...t, completed: !t.completed } : t
      );
      const justCompletedAny = updatedPlan.some((t) => t.id === id && t.completed);
      let nextStreak = prev.streak;
      let nextLastDate = prev.lastStudiedDate;

      if (justCompletedAny && prev.lastStudiedDate !== todayStr) {
        const yStr = seoulDate(new Date(Date.now() - 86_400_000));
        nextStreak = prev.lastStudiedDate === yStr ? prev.streak + 1 : Math.max(1, prev.streak + 1);
        nextLastDate = todayStr;
      }

      return {
        ...prev,
        plan: updatedPlan,
        streak: nextStreak,
        lastStudiedDate: nextLastDate,
      };
    });
  };

  // STEP 3-1: 리마인드 발송 (웹 알림 + Discord Webhook)
  const handleSendReminder = async () => {
    if (!activeCourse) return;
    const remaining = todayTasks.filter((t) => !t.completed);
    const remainingCount = remaining.length;
    const estMin = remaining.reduce((sum, t) => sum + (t.estimatedMinutes || 30), 0);

    if (typeof window !== 'undefined' && 'Notification' in window) {
      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        new Notification('StudyLoop 학습 리마인드', {
          body: `${activeCourse.subject || '전공'} 오늘 남은 미션 ${remainingCount}건 (약 ${estMin}분) · 현재 ${activeCourse.streak}일 연속 학습 중`,
        });
      }
    }

    if (activeCourse.webhookUrl.trim()) {
      const res = await callApi<{ ok: boolean }>(
        {
          action: 'send_reminder',
          webhookUrl: activeCourse.webhookUrl.trim(),
          subject: activeCourse.subject,
          remainingCount,
          estimatedMinutes: estMin,
          streak: activeCourse.streak,
        },
        'Discord 리마인드 발송 중...'
      );
      if (res?.ok) {
        setStatusMsg('브라우저 및 Discord 리마인드를 발송했습니다.');
      }
    } else {
      setStatusMsg('브라우저 리마인드 알림을 확인해 주세요. (Discord URL 입력 시 메신저 전송 가능)');
    }
  };

  // STEP 3-2: 정답 차단 스캐폴딩 튜터
  const handleAskTutor = async () => {
    if (!activeCourse || !tutorInput.trim()) return;
    const q = tutorInput.trim();
    const userMsg = {
      role: 'user' as const,
      content: q,
      timestamp: new Date().toLocaleTimeString(),
    };
    const nextHistory = [...activeCourse.tutorHistory, userMsg];

    updateActiveCourse((prev) => ({
      ...prev,
      tutorHistory: [...prev.tutorHistory, userMsg],
      hintCount: prev.hintCount + 1,
    }));
    setTutorInput('');

    const data = await callApi<{ coreConcept: string; sourceRef: string; reply: string }>(
      {
        action: 'scaffold_tutor',
        subject: activeCourse.subject,
        question: q,
        materialText: activeCourse.materialText,
        pdfBase64: pdfBase64 || undefined,
        history: nextHistory,
      },
      '자료 근거 검색 및 스캐폴딩 힌트 생성 중...'
    );

    if (data?.reply) {
      updateActiveCourse((prev) => ({
        ...prev,
        tutorHistory: [
          ...prev.tutorHistory,
          {
            role: 'assistant',
            content: data.reply,
            coreConcept: data.coreConcept,
            sourceRef: data.sourceRef,
            timestamp: new Date().toLocaleTimeString(),
          },
        ],
      }));
    }
  };

  // STEP 3-3: 적응형 퀴즈 생성
  const handleGenerateQuiz = async (targetLevel: 1 | 2 | 3 = quizLevel) => {
    if (!activeCourse) return;
    const unit =
      activeCourse.units.find((u) => u.id === selectedUnitId) || activeCourse.units[0];
    if (!unit) {
      setErrorMsg('퀴즈를 생성할 단원이 없습니다. 1단계에서 단원을 먼저 확정해 주세요.');
      return;
    }
    setSelectedUnitId(unit.id);
    setQuizLevel(targetLevel);
    setSelectedOption(null);
    setQuizSubmitted(false);

    const data = await callApi<{ quiz: QuizQuestion }>(
      {
        action: 'generate_quiz',
        subject: activeCourse.subject,
        unit,
        level: targetLevel,
        examTrend: activeCourse.examTrend,
        materialText: activeCourse.materialText,
        pdfBase64: pdfBase64 || undefined,
      },
      `Lv.${targetLevel} 적응형 퀴즈 출제 중...`
    );

    if (data?.quiz) {
      setCurrentQuiz(data.quiz);
    }
  };

  // STEP 3-3 & 4: 퀴즈 채점 → 단원 숙달도 갱신 + 오답노트 자동 등록
  const handleSubmitQuiz = () => {
    if (!currentQuiz || selectedOption === null) return;
    setQuizSubmitted(true);
    const isCorrect = selectedOption === currentQuiz.answerIndex;

    updateActiveCourse((prev) => {
      const updatedUnits = prev.units.map((u) => {
        if (u.id !== selectedUnitId && u.title !== currentQuiz.unitTitle) return u;
        const nextAttempts = u.attempts + 1;
        const nextCorrect = u.correct + (isCorrect ? 1 : 0);
        const ratio = Math.round((nextCorrect / nextAttempts) * 100);
        const bonus = isCorrect ? currentQuiz.level * 5 : -5;
        const nextMastery = Math.max(0, Math.min(100, Math.round(ratio * 0.8 + bonus)));
        return {
          ...u,
          attempts: nextAttempts,
          correct: nextCorrect,
          mastery: nextMastery,
        };
      });

      const nextWrongNotes = isCorrect
        ? prev.wrongNotes
        : [
            {
              id: `wn_${Date.now()}`,
              unitTitle: currentQuiz.unitTitle,
              concept: currentQuiz.concept,
              question: currentQuiz.question,
              sourceRef: currentQuiz.sourceRef,
              createdAt: new Date().toLocaleDateString(),
            },
            ...prev.wrongNotes,
          ];

      return {
        ...prev,
        units: updatedUnits,
        wrongNotes: nextWrongNotes,
      };
    });
  };

  // STEP 5: 동적 재계획 제안 생성
  const handleReplan = async () => {
    if (!activeCourse) return;
    const incompleteTasks = activeCourse.plan.filter((t) => !t.completed);
    const data = await callApi<{ summary: string; plan: DailyTask[] }>(
      {
        action: 'replan',
        subject: activeCourse.subject,
        daysLeft,
        dailyHours: activeCourse.dailyHours,
        units: activeCourse.units,
        incompleteTasks,
        wrongNotes: activeCourse.wrongNotes,
      },
      '취약 단원 및 미이행 분량 기반 일정 재조정 중...'
    );

    if (data?.plan) {
      setReplanSummary(data.summary);
      setProposedPlan(data.plan);
    }
  };

  // STEP 5 사용자 승인 → STEP 2~3으로 순환 반영
  const handleApproveReplan = () => {
    if (!proposedPlan) return;
    updateActiveCourse((prev) => ({ ...prev, plan: proposedPlan }));
    setProposedPlan(null);
    setStatusMsg('재조정된 로드맵이 승인되어 실행 단계에 반영되었습니다.');
    setStep(3);
  };

  if (!hydrated || !activeCourse) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        StudyLoop 학습 데이터를 불러오는 중...
      </div>
    );
  }

  const saveBadgeText =
    saveStatus === 'saving'
      ? '저장 중...'
      : saveStatus === 'error'
        ? '저장 오류'
        : user
          ? '클라우드 저장됨'
          : '게스트 로컬 저장';

  const saveBadgeClass =
    saveStatus === 'saving'
      ? 'bg-amber-50 text-amber-700 border-amber-200'
      : saveStatus === 'error'
        ? 'bg-rose-50 text-rose-700 border-rose-200'
        : user
          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
          : 'bg-slate-100 text-slate-600 border-slate-200';

  const showQuizFeedbackBar = step === 3 && currentQuiz !== null && quizSubmitted;
  const isQuizCorrect = currentQuiz !== null && selectedOption === currentQuiz.answerIndex;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={() => setStatusMsg('계정이 동기화되었습니다.')}
      />

      {/* 상단 대시보드 헤더 */}
      <header className="top-0 z-10 border-b-2 border-slate-200 bg-white/95 backdrop-blur md:sticky">
        <div className="mx-auto max-w-5xl space-y-2.5 px-3 py-3 md:px-4">
          {/* 1줄: 브랜드 + 인증/동기화 컨트롤 */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="text-lg font-extrabold tracking-tight text-slate-900 max-md:flex max-md:items-center max-md:gap-2 max-[360px]:text-base">
                <span aria-hidden="true" className="size-8 rounded-[10px] bg-[url(/icons/icon-180.png)] bg-cover max-[360px]:size-6 md:hidden" />
                StudyLoop{' '}
                <span className="hidden text-xs font-extrabold text-[#1CB0F6] md:inline">Agentic AI Tutor</span>
              </h1>
              <p className="hidden text-xs text-slate-500 md:block">
                정답 차단 스캐폴딩 · 성과 연동 동적 시험 관리 에이전트
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className={`rounded-full border px-2.5 py-1 font-semibold ${saveBadgeClass}`}>
                {saveBadgeText}
              </span>

              {user ? (
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="max-w-[160px] truncate rounded-full bg-indigo-50 px-2.5 py-1 font-semibold text-indigo-700 max-md:max-w-28">
                    {user.email}
                  </span>
                  <ChunkyButton
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleLogout}
                    className="max-md:min-h-11"
                  >
                    로그아웃
                  </ChunkyButton>
                </div>
              ) : (
                <ChunkyButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setAuthModalOpen(true)}
                  className="max-md:min-h-11"
                >
                  로그인<span className="max-md:sr-only"> / 클라우드 동기화</span>
                </ChunkyButton>
              )}
            </div>
          </div>

          {/* 2줄: 다중 과목 스위처 + 핵심 지표 */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
            <div className="flex items-center gap-1.5 text-xs max-md:w-full md:flex-wrap">
              <select
                value={activeCourse.id}
                onChange={(e) => handleSelectCourse(e.target.value)}
                aria-label="과목 선택"
                className="min-w-0 rounded-xl border-2 border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-800 max-md:h-11 max-md:flex-1 max-md:truncate max-md:text-sm md:max-w-[220px]"
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.subject.trim() || '제목 없는 과목'}
                  </option>
                ))}
              </select>
              <ChunkyButton
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleAddCourse}
                className="shrink-0 max-md:min-h-11"
              >
                + 새 과목
              </ChunkyButton>
              <ChunkyButton
                type="button"
                variant="outline"
                size="sm"
                onClick={handleDeleteCurrentCourse}
                className="shrink-0 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 max-md:min-h-11 max-md:px-3"
              >
                삭제
              </ChunkyButton>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs font-extrabold max-md:w-full max-md:[&>span]:px-2">
              <span className="rounded-xl border-2 border-slate-200 bg-slate-50 px-2.5 py-1 text-slate-700">
                D-{daysLeft}
              </span>
              <span className="rounded-xl border-2 border-[#FFD8A8] bg-[#FFF4E6] px-2.5 py-1 text-[#FF9600]">
                🔥 연속 {activeCourse.streak}일
              </span>
              <span className="rounded-xl border-2 border-[#BEE8FF] bg-[#F0FAFF] px-2.5 py-1 text-[#1899D6]">
                숙달도 {avgMastery}%
              </span>
              <ChunkyButton
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleResetCurrentCourse}
                className="px-2 py-1 text-slate-500 max-md:ml-auto max-md:min-h-9"
              >
                과목 초기화
              </ChunkyButton>
            </div>
          </div>
        </div>

        {/* 5단계 워크플로우 탭 (데스크톱 전용 — 모바일은 하단 MobileBottomNav 사용) */}
        <nav className="mx-auto hidden max-w-5xl gap-1.5 overflow-x-auto px-4 pb-2.5 md:flex">
          {[
            { id: 1, label: '1. 목표 설정' },
            { id: 2, label: '2. 계획 수립' },
            { id: 3, label: '3. 다단계 실행' },
            { id: 4, label: '4. 결과 점검' },
            { id: 5, label: '5. 피드백·재계획' },
          ].map((item) => (
            <ChunkyButton
              key={item.id}
              type="button"
              variant={step === item.id ? 'primary' : 'outline'}
              size="sm"
              onClick={() => setStep(item.id as 1 | 2 | 3 | 4 | 5)}
              className="whitespace-nowrap"
            >
              {item.label}
            </ChunkyButton>
          ))}
        </nav>
      </header>

      <main
        className={`mx-auto max-w-5xl space-y-4 px-4 py-6 wrap-anywhere
          max-md:px-3 max-md:pt-4
          ${
            showQuizFeedbackBar
              ? 'pb-48 max-md:pb-[calc(16rem+env(safe-area-inset-bottom))]'
              : 'max-md:pb-[calc(5rem+env(safe-area-inset-bottom))]'
          }
          max-md:[&_button]:min-h-11 max-md:[&_select]:min-h-11
          max-md:[&_input:not([type=checkbox])]:min-h-11 max-md:[&_input]:min-w-0
          max-md:[&_textarea]:text-base`}
      >
        {/* 상태/에러 배너 */}
        {loading && (
          <div className="rounded-2xl border-2 border-[#BEE8FF] bg-[#F0FAFF] px-4 py-3 text-sm font-bold text-[#1899D6]">
            ⏳ {loading}
          </div>
        )}
        {errorMsg && (
          <div className="rounded-2xl border-2 border-[#FFB2B2] bg-[#FFDFE0] px-4 py-3 text-sm font-bold text-[#EA2B2B]">
            ⚠️ {errorMsg}
          </div>
        )}
        {statusMsg && (
          <div className="rounded-2xl border-2 border-[#A5E870] bg-[#D7FFB8] px-4 py-3 text-sm font-bold text-[#3B8702]">
            ✅ {statusMsg}
          </div>
        )}

        {/* STEP 1: 목표 설정 */}
        {step === 1 && (
          <StudyCard className="space-y-4 max-md:p-4">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">STEP 1. 목표 설정 및 전공 자료 분석</h2>
              <p className="text-xs text-slate-500">
                업로드한 자료는 본인 계정 내에서만 근거 검색에 활용되며, AI가 추출한 단원은 사용자가 직접 검토·확정합니다.
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">과목명</label>
                <input
                  value={activeCourse.subject}
                  onChange={(e) =>
                    updateActiveCourse((prev) => ({ ...prev, subject: e.target.value }))
                  }
                  placeholder="예: 재료열역학 2"
                  className="w-full rounded-xl border-2 border-slate-200 px-3 py-2 text-sm focus:border-[#1CB0F6] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  시험 일자 (D-Day)
                </label>
                <input
                  type="date"
                  value={activeCourse.examDate}
                  onChange={(e) =>
                    updateActiveCourse((prev) => ({ ...prev, examDate: e.target.value }))
                  }
                  className="w-full rounded-xl border-2 border-slate-200 px-3 py-2 text-sm focus:border-[#1CB0F6] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  일일 가용 시간 (시간)
                </label>
                <input
                  type="number"
                  min={0.5}
                  max={12}
                  step={0.5}
                  value={activeCourse.dailyHours}
                  onChange={(e) =>
                    updateActiveCourse((prev) => ({ ...prev, dailyHours: Number(e.target.value) }))
                  }
                  className="w-full rounded-xl border-2 border-slate-200 px-3 py-2 text-sm focus:border-[#1CB0F6] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                교수 출제 경향 및 시험 범위 메모
              </label>
              <input
                value={activeCourse.examTrend}
                onChange={(e) =>
                  updateActiveCourse((prev) => ({ ...prev, examTrend: e.target.value }))
                }
                placeholder="예: 유도 증명 40%, 상평형도 해석 및 계산 60%, 강의노트 예제 변형 다수"
                className="w-full rounded-xl border-2 border-slate-200 px-3 py-2 text-sm focus:border-[#1CB0F6] focus:outline-none"
              />
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-4">
                <label className="mb-2 block text-xs font-bold text-slate-700">
                  강의자료 PDF 업로드 (3.5MB 이하)
                </label>
                <input
                  type="file"
                  accept="application/pdf"
                  onChange={handleFileUpload}
                  className="block w-full text-xs text-slate-600"
                />
                {activeCourse.materialFileName && (
                  <p className="mt-2 text-xs font-semibold text-[#1899D6]">
                    로드된 파일: {activeCourse.materialFileName}{' '}
                    {pdfBase64
                      ? '(원본 활성)'
                      : activeCourse.materialText.trim()
                        ? '(핵심요약 텍스트 저장됨)'
                        : '(새로고침됨 - 재업로드 필요)'}
                  </p>
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  또는 강의노트·시험범위 텍스트 직접 붙여넣기
                </label>
                <textarea
                  rows={4}
                  value={activeCourse.materialText}
                  onChange={(e) =>
                    updateActiveCourse((prev) => ({ ...prev, materialText: e.target.value }))
                  }
                  placeholder="PDF 대신 텍스트 요약본, 목차, 핵심 개념 정리본을 붙여넣어도 됩니다."
                  className="w-full rounded-xl border-2 border-slate-200 px-3 py-2 text-sm focus:border-[#1CB0F6] focus:outline-none"
                />
              </div>
            </div>

            <ChunkyButton
              type="button"
              variant="primary"
              size="md"
              onClick={handleAnalyzeGoal}
              disabled={!!loading}
            >
              AI 자료 분석 및 단원 구조화 실행
            </ChunkyButton>

            {/* 사용자 검토 단계 */}
            {activeCourse.units.length > 0 && (
              <div className="mt-4 space-y-3 border-t-2 border-slate-100 pt-4">
                <div className="flex items-center justify-between gap-2 max-md:flex-col max-md:items-stretch">
                  <h3 className="text-sm font-extrabold text-slate-800">
                    [사용자 검토] AI 추출 단원 확인 및 가중치 조정
                  </h3>
                  <ChunkyButton
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setStep(2)}
                  >
                    검토 확정 → 2단계 계획 수립
                  </ChunkyButton>
                </div>

                <div className="grid gap-3 md:grid-cols-2">
                  {activeCourse.units.map((u) => (
                    <StudyCard key={u.id} className="p-4 max-md:p-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <MathText
                          content={u.title}
                          className="text-sm font-extrabold text-slate-900 [&_p]:mb-0"
                        />
                        <ChunkyButton
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => removeUnit(u.id)}
                          className="shrink-0 px-2 py-1 text-xs text-rose-500 hover:bg-rose-50 hover:text-rose-600 max-md:min-w-11"
                        >
                          제외
                        </ChunkyButton>
                      </div>
                      <div className="mt-2 flex items-center gap-2 text-xs">
                        <span className="font-semibold text-slate-700">중요도:</span>
                        <select
                          value={u.importance}
                          onChange={(e) => updateUnitImportance(u.id, e.target.value as Level3)}
                          className="rounded-lg border-2 border-slate-200 bg-white px-2 py-0.5 font-semibold"
                        >
                          <option value="상">상</option>
                          <option value="중">중</option>
                          <option value="하">하</option>
                        </select>
                        <span className="text-slate-500">· 예상 난이도: {u.difficulty}</span>
                      </div>
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {u.keyConcepts.map((c, i) => (
                          <span
                            key={i}
                            className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                          >
                            <MathText content={c} className="inline [&_p]:mb-0 [&_p]:inline" />
                          </span>
                        ))}
                      </div>
                    </StudyCard>
                  ))}
                </div>
              </div>
            )}
          </StudyCard>
        )}

        {/* STEP 2: 다중 과목 통합 실행계획 수립 */}
        {step === 2 && (
          <div className="space-y-4">
            {(plannerNotice || projectionResult.error) && (
              <div className="rounded-2xl border-2 border-[#FFD8A8] bg-[#FFF4E6] px-4 py-3 text-xs font-bold text-[#D97706]">
                ⚠️ {plannerNotice || projectionResult.error}
              </div>
            )}

            {!hasSavedSettings && (
              <div className="rounded-2xl border-2 border-[#BEE8FF] bg-[#F0FAFF] px-4 py-3 text-xs font-bold text-[#1899D6]">
                💡 아직 저장된 공통 가용시간 설정이 없습니다. 아래에서 전체 과목이 공유할 하루
                학습 시간과 개인 일정을 설정한 뒤 통합 초안을 계산해 보세요.
              </div>
            )}

            <DailyBudgetSettingsCard
              dailyBaseMinutes={dailyBaseMinutes}
              onDailyBaseMinutesChange={setDailyBaseMinutes}
              days={plannerDays}
              onDaysChange={setPlannerDays}
              exams={syncedExams}
              onExamsChange={setCustomExams}
              courses={courseMetas}
              defaultStartDate={todayIso || undefined}
              disabled={planActionBusy}
              onSubmit={() => void handleCalculateIntegratedDraft()}
              submitLabel={
                planActionBusy
                  ? '통합 학습계획 계산 중...'
                  : '다중 과목 통합 학습계획 초안 계산'
              }
            />

            {excludedUnitKeys.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-[#FFD8A8] bg-[#FFF9F0] px-4 py-3 text-xs">
                <span className="font-bold text-[#D97706]">
                  범위 축소 대안으로 {excludedUnitKeys.length}개 단원이 초안에서 제외되어 있습니다.
                </span>
                <ChunkyButton
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={planActionBusy}
                  onClick={() =>
                    void handleCalculateIntegratedDraft({ excludedOverride: [] })
                  }
                >
                  제외 단원 모두 복원 후 재계산
                </ChunkyButton>
              </div>
            )}

            {planDraft && (
              <PlanDraftReviewCard
                draft={planDraft}
                courses={courseMetas}
                units={unitMetas}
                strategy={plannerStrategy}
                onApprove={(draft) => void handleApproveIntegratedPlan(draft)}
                onReject={handleRejectIntegratedDraft}
                onSelectAlternative={handleApplyShortageAlternative}
                onOpenDiff={activePlan ? () => setDiffModalOpen(true) : undefined}
                isSubmitting={planActionBusy}
              />
            )}

            {/* 현재 과목 활성 일정 및 기존 단일 과목 AI 로드맵 하위 호환 */}
            <StudyCard className="space-y-4 max-md:p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h2 className="text-base font-extrabold text-slate-900">
                      {activePlan
                        ? `현재 과목 활성 일정 (통합 v${activePlan.version})`
                        : '현재 과목 시험 로드맵 (단일 과목 AI 보조)'}
                    </h2>
                    {activePlan && (
                      <span className="rounded-xl border border-[#A5E870] bg-[#D7FFB8] px-2 py-0.5 text-[11px] font-extrabold text-[#3B8702]">
                        승인 완료
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500">
                    {activePlan
                      ? `승인된 통합 계획에서 '${activeCourse.subject || '현재 과목'}'에 배정된 일정입니다. (원본 완료 이력 자동 보존)`
                      : `통합 계획 승인 전에도 현재 과목(D-${daysLeft}) 단독 AI 로드맵을 참고용으로 생성할 수 있습니다.`}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {activePlan ? (
                    <ChunkyButton
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setStep(3)}
                    >
                      3단계 학습 시작 →
                    </ChunkyButton>
                  ) : (
                    <ChunkyButton
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleGeneratePlan}
                      disabled={!!loading}
                    >
                      단일 과목 AI 로드맵 생성
                    </ChunkyButton>
                  )}
                </div>
              </div>

              {displayedCourseTasks.length > 0 && (
                <div className="space-y-2.5">
                  {!activePlan && (
                    <div className="flex items-center justify-between gap-2 max-md:flex-col max-md:items-stretch">
                      <span className="text-xs font-bold text-slate-600">
                        [단일 과목 참고 로드맵] 강도를 조정한 뒤 3단계로 이동하세요.
                      </span>
                      <ChunkyButton
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => setStep(3)}
                      >
                        로드맵 승인 → 3단계 학습 시작
                      </ChunkyButton>
                    </div>
                  )}

                  {displayedCourseTasks.map((task) => (
                    <StudyCard
                      key={task.id}
                      className={`flex flex-wrap items-center justify-between gap-2 p-3.5 text-sm ${
                        task.completed ? 'border-[#A5E870] bg-[#F3FFE8]' : ''
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <span className="mr-2 rounded-lg bg-[#F0FAFF] px-2 py-0.5 text-xs font-extrabold text-[#1899D6]">
                          {task.dateLabel}
                        </span>
                        <span className="font-bold text-slate-900">{task.unitTitle}</span>
                        {task.completed && (
                          <span className="ml-2 rounded-lg bg-[#D7FFB8] px-1.5 py-0.5 text-[10px] font-extrabold text-[#3B8702]">
                            완료
                          </span>
                        )}
                        <MathText
                          content={task.mission}
                          className="mt-1 text-xs text-slate-600 [&_p]:mb-0"
                        />
                      </div>
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-semibold text-slate-500">
                          {task.estimatedMinutes}분
                        </span>
                        {activePlan ? (
                          <span className="rounded-lg bg-slate-100 px-2 py-1 font-bold text-slate-700">
                            {task.intensity}
                          </span>
                        ) : (
                          <select
                            value={task.intensity}
                            onChange={(e) =>
                              updateTaskIntensity(task.id, e.target.value as Intensity)
                            }
                            className="rounded-lg border-2 border-slate-200 bg-white px-2 py-1 font-semibold"
                          >
                            <option value="집중">집중</option>
                            <option value="보통">보통</option>
                            <option value="복습">복습</option>
                          </select>
                        )}
                      </div>
                    </StudyCard>
                  ))}
                </div>
              )}
            </StudyCard>
          </div>
        )}

        {/* STEP 3: 다단계 실행 (일일 미션/리마인드 + 스캐폴딩 튜터 + 적응형 퀴즈) */}
        {step === 3 && (
          <div className="space-y-4">
            {/* 3-1. 습관 관리 및 리마인드 */}
            <StudyCard className="max-md:p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h2 className="text-base font-extrabold text-slate-900">
                      ① 오늘의 일일 미션 & 이탈 방지 리마인드
                    </h2>
                    {activePlan && (
                      <span className="rounded-lg border border-[#BEE8FF] bg-[#F0FAFF] px-2 py-0.5 text-[11px] font-extrabold text-[#1899D6]">
                        통합 v{activePlan.version}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500">
                    일일 할당량을 달성하면 연속 학습 일수(Streak)가 누적되며, 통합 계획 미션은
                    완료 시각과 함께 자동 저장됩니다.
                  </p>
                </div>
                <ChunkyButton
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleSendReminder}
                >
                  🔔 미완료 리마인드 테스트 발송
                </ChunkyButton>
              </div>

              {activePlan && (
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <ChunkyButton
                    type="button"
                    variant={todayViewScope === 'course' ? 'secondary' : 'outline'}
                    size="sm"
                    onClick={() => setTodayViewScope('course')}
                  >
                    현재 과목 ({todayTasks.length}건)
                  </ChunkyButton>
                  <ChunkyButton
                    type="button"
                    variant={todayViewScope === 'all' ? 'secondary' : 'outline'}
                    size="sm"
                    onClick={() => setTodayViewScope('all')}
                  >
                    전체 과목 통합 ({todayAllMissions.length}건)
                  </ChunkyButton>
                </div>
              )}

              <div className="mt-3">
                <StudyProgressBar
                  current={
                    activePlan && todayViewScope === 'all'
                      ? todayAllMissions.filter((m) => m.status === 'COMPLETED').length
                      : todayCompletedCount
                  }
                  total={
                    activePlan && todayViewScope === 'all'
                      ? todayAllMissions.length
                      : todayTasks.length
                  }
                  streak={activeCourse.streak}
                  label={
                    activePlan && todayViewScope === 'all' ? '전체 오늘 미션' : '오늘 미션'
                  }
                />
              </div>

              <div className="mt-3 space-y-2">
                {activePlan && todayViewScope === 'all' ? (
                  todayAllMissions.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      오늘({todayIso}) 전체 과목에 배정된 미션이 없습니다. 2단계에서 통합 계획을
                      확인해 주세요.
                    </p>
                  ) : (
                    todayAllMissions.map((mission) => {
                      const isCompleted = mission.status === 'COMPLETED';
                      const isBusy = !!busyMissionIds[mission.id];
                      const courseName =
                        courseMetas.find((c) => c.id === mission.courseId)?.title ??
                        mission.courseId;
                      return (
                        <label
                          key={mission.id}
                          className={`flex items-center justify-between rounded-2xl border-2 border-b-4 p-3 transition max-md:flex-wrap max-md:gap-2 ${
                            isBusy ? 'cursor-wait opacity-70' : 'cursor-pointer'
                          } ${
                            isCompleted
                              ? 'border-[#A5E870] bg-[#F3FFE8]'
                              : 'border-slate-200 bg-white hover:border-[#1CB0F6] hover:bg-[#F0FAFF]'
                          }`}
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-3">
                            <input
                              type="checkbox"
                              checked={isCompleted}
                              disabled={isBusy}
                              onChange={() =>
                                void handleToggleIntegratedMission(mission.id, !isCompleted)
                              }
                              className="size-4 shrink-0 accent-[#58CC02] max-md:size-5"
                            />
                            <div
                              className={`min-w-0 flex-1 ${
                                isCompleted ? 'line-through opacity-60' : ''
                              }`}
                            >
                              <p className="text-xs font-extrabold text-[#1899D6]">
                                {courseName}
                              </p>
                              <MathText
                                content={mission.mission}
                                className="text-sm font-bold text-slate-900 [&_p]:mb-0"
                              />
                            </div>
                          </div>
                          <span className="shrink-0 rounded-xl bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600 max-md:ml-8">
                            {isBusy ? '저장 중...' : `${mission.estimatedMinutes}분`}
                          </span>
                        </label>
                      );
                    })
                  )
                ) : todayTasks.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    배정된 오늘 미션이 없습니다. 2단계에서 통합 학습계획을 수립·승인해 주세요.
                  </p>
                ) : (
                  todayTasks.map((task) => {
                    const isBusy = !!busyMissionIds[task.id];
                    return (
                      <label
                        key={task.id}
                        className={`flex items-center justify-between rounded-2xl border-2 border-b-4 p-3 transition max-md:flex-wrap max-md:gap-2 ${
                          isBusy ? 'cursor-wait opacity-70' : 'cursor-pointer'
                        } ${
                          task.completed
                            ? 'border-[#A5E870] bg-[#F3FFE8]'
                            : 'border-slate-200 bg-white hover:border-[#1CB0F6] hover:bg-[#F0FAFF]'
                        }`}
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <input
                            type="checkbox"
                            checked={task.completed}
                            disabled={isBusy}
                            onChange={() => toggleTaskComplete(task.id)}
                            className="size-4 shrink-0 accent-[#58CC02] max-md:size-5"
                          />
                          <div
                            className={`min-w-0 flex-1 ${
                              task.completed ? 'line-through opacity-60' : ''
                            }`}
                          >
                            <p className="text-sm font-bold text-slate-900">{task.unitTitle}</p>
                            <MathText
                              content={task.mission}
                              className="text-xs text-slate-600 [&_p]:mb-0"
                            />
                          </div>
                        </div>
                        <span className="shrink-0 rounded-xl bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600 max-md:ml-8">
                          {isBusy
                            ? '저장 중...'
                            : `${task.intensity} · ${task.estimatedMinutes}분`}
                        </span>
                      </label>
                    );
                  })
                )}
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2 border-t-2 border-slate-100 pt-3">
                <input
                  value={activeCourse.webhookUrl}
                  onChange={(e) =>
                    updateActiveCourse((prev) => ({ ...prev, webhookUrl: e.target.value }))
                  }
                  placeholder="(선택) Discord Webhook URL 입력 시 메신저로 리마인드 발송"
                  className="flex-1 rounded-xl border-2 border-slate-200 px-3 py-1.5 text-xs focus:border-[#1CB0F6] focus:outline-none"
                />
              </div>
            </StudyCard>

            {/* 3-2. 정답 제한형 스캐폴딩 튜터 + 3-3. 적응형 퀴즈 */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {/* 스캐폴딩 튜터 */}
              <StudyCard className="flex flex-col max-md:p-4">
                <h2 className="text-base font-extrabold text-slate-900">② 정답 차단 스캐폴딩 튜터</h2>
                <p className="mb-3 text-xs text-slate-500">
                  문제를 질문해도 정답을 바로 주지 않으며, 원문 출처와 응용 방향만 단계적으로 안내합니다.
                </p>

                <div className="mb-3 h-72 space-y-2.5 overflow-y-auto rounded-2xl border-2 border-slate-100 bg-slate-50 p-3">
                  {activeCourse.tutorHistory.length === 0 && (
                    <p className="text-xs text-slate-400">
                      막히는 전공 문제나 개념을 질문해 보세요. (예: &quot;엔트로피 변화량 계산할 때 가역 경로를 어떻게 잡아야 해?&quot;)
                    </p>
                  )}
                  {activeCourse.tutorHistory.map((m, i) => (
                    <div
                      key={i}
                      className={`rounded-2xl p-3 text-xs ${
                        m.role === 'user'
                          ? 'ml-8 bg-[#1CB0F6] font-medium text-white'
                          : 'mr-4 border-2 border-slate-200 bg-white text-slate-800'
                      }`}
                    >
                      {m.coreConcept && (
                        <div className="mb-1.5 flex flex-wrap gap-1">
                          <span className="rounded-lg bg-[#F0FAFF] px-2 py-0.5 text-[11px] font-extrabold text-[#1899D6]">
                            개념:{' '}
                            <MathText
                              content={m.coreConcept}
                              className="inline [&_p]:mb-0 [&_p]:inline"
                            />
                          </span>
                          {m.sourceRef && (
                            <span className="rounded-lg bg-[#F3FFE8] px-2 py-0.5 text-[11px] font-bold text-[#3B8702]">
                              출처(교차검증): {m.sourceRef}
                            </span>
                          )}
                        </div>
                      )}
                      <MathText
                        content={m.content}
                        className={
                          m.role === 'user'
                            ? 'text-xs text-white [&_code]:bg-white/20 [&_code]:text-white [&_strong]:text-white'
                            : 'text-xs text-slate-800'
                        }
                      />
                    </div>
                  ))}
                </div>

                <div className="mt-auto flex gap-2">
                  <input
                    value={tutorInput}
                    onChange={(e) => setTutorInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleAskTutor()}
                    placeholder="질문 입력 (정답 대신 개념 힌트 제공)"
                    className="flex-1 rounded-xl border-2 border-slate-200 px-3 py-2 text-xs focus:border-[#1CB0F6] focus:outline-none"
                  />
                  <ChunkyButton
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={handleAskTutor}
                    disabled={!!loading}
                  >
                    질문
                  </ChunkyButton>
                </div>
              </StudyCard>

              {/* 적응형 퀴즈 */}
              <StudyCard className="max-md:p-4">
                <h2 className="text-base font-extrabold text-slate-900">③ 기초 → 응용 적응형 퀴즈</h2>
                <p className="mb-3 text-xs text-slate-500">
                  낮은 난이도부터 개념을 확인하며, 오답 시 자동으로 취약 개념 오답노트에 등록됩니다.
                </p>

                <div className="mb-3 flex flex-wrap gap-2">
                  <select
                    value={selectedUnitId}
                    onChange={(e) => setSelectedUnitId(e.target.value)}
                    className="min-w-0 flex-1 truncate rounded-xl border-2 border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold max-md:basis-full"
                  >
                    {activeCourse.units.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.title} (숙달도 {u.mastery}%)
                      </option>
                    ))}
                  </select>
                  <select
                    value={quizLevel}
                    onChange={(e) => setQuizLevel(Number(e.target.value) as 1 | 2 | 3)}
                    className="rounded-xl border-2 border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold"
                  >
                    <option value={1}>Lv.1 기초</option>
                    <option value={2}>Lv.2 응용</option>
                    <option value={3}>Lv.3 심화</option>
                  </select>
                  <ChunkyButton
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => handleGenerateQuiz(quizLevel)}
                    disabled={!!loading}
                  >
                    퀴즈 출제
                  </ChunkyButton>
                </div>

                {currentQuiz && (
                  <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-slate-50 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-extrabold text-[#1899D6]">
                      <span>
                        Lv.{currentQuiz.level} ·{' '}
                        <MathText
                          content={currentQuiz.concept}
                          className="inline [&_p]:mb-0 [&_p]:inline"
                        />
                      </span>
                      <span className="text-slate-500">근거: {currentQuiz.sourceRef}</span>
                    </div>

                    <MathText
                      content={currentQuiz.question}
                      className="text-sm font-bold text-slate-900"
                    />

                    <div className="space-y-2">
                      {currentQuiz.options.map((opt, idx) => {
                        const isSelected = selectedOption === idx;
                        const isAnswer = idx === currentQuiz.answerIndex;
                        const optionStyle = quizSubmitted
                          ? isAnswer
                            ? 'border-[#58CC02] bg-[#D7FFB8] font-bold text-[#3B8702]'
                            : isSelected
                              ? 'border-[#FF4B4B] bg-[#FFDFE0] text-[#C81E1E]'
                              : 'border-slate-200 bg-white opacity-75'
                          : isSelected
                            ? 'border-[#1CB0F6] bg-[#E5F6FF] font-semibold text-[#1899D6]'
                            : 'cursor-pointer border-slate-200 bg-white hover:border-[#1CB0F6] hover:bg-[#F0FAFF] active:translate-y-[2px] active:border-b-2';

                        return (
                          <div
                            key={idx}
                            role="button"
                            tabIndex={quizSubmitted ? -1 : 0}
                            aria-disabled={quizSubmitted}
                            aria-pressed={isSelected}
                            onClick={() => {
                              if (!quizSubmitted) setSelectedOption(idx);
                            }}
                            onKeyDown={(e) => {
                              if (!quizSubmitted && (e.key === 'Enter' || e.key === ' ')) {
                                e.preventDefault();
                                setSelectedOption(idx);
                              }
                            }}
                            className={`flex min-h-11 w-full items-start gap-2.5 rounded-2xl border-2 border-b-4 px-3 py-2.5 text-left text-xs transition select-none ${optionStyle}`}
                          >
                            <span
                              className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-lg border text-[11px] font-extrabold ${
                                quizSubmitted && isAnswer
                                  ? 'border-[#58CC02] bg-[#58CC02] text-white'
                                  : quizSubmitted && isSelected
                                    ? 'border-[#FF4B4B] bg-[#FF4B4B] text-white'
                                    : isSelected
                                      ? 'border-[#1CB0F6] bg-[#1CB0F6] text-white'
                                      : 'border-slate-200 bg-slate-50 text-slate-500'
                              }`}
                            >
                              {idx + 1}
                            </span>
                            <MathText
                              content={opt}
                              className="min-w-0 flex-1 text-xs [&_p]:mb-0"
                            />
                          </div>
                        );
                      })}
                    </div>

                    {!quizSubmitted ? (
                      <ChunkyButton
                        type="button"
                        variant="primary"
                        size="md"
                        fullWidth
                        onClick={handleSubmitQuiz}
                        disabled={selectedOption === null}
                      >
                        정답 제출 및 숙달도 반영
                      </ChunkyButton>
                    ) : (
                      <div className="space-y-2 rounded-2xl border-2 border-slate-200 bg-white p-3 text-xs">
                        <p
                          className={`font-extrabold ${
                            isQuizCorrect ? 'text-[#46A302]' : 'text-[#EA2B2B]'
                          }`}
                        >
                          {isQuizCorrect
                            ? '✅ 정답입니다! 하단 피드백 바에서 다음 단계에 도전해 보세요.'
                            : '❌ 오답입니다. 취약 개념 오답노트에 자동 등록되었습니다.'}
                        </p>
                        <MathText
                          content={currentQuiz.explanation}
                          className="text-xs text-slate-700"
                        />
                        <p className="text-[11px] font-semibold text-[#3B8702]">
                          ※ AI 해설 출처({currentQuiz.sourceRef})를 원문과 교차 확인하세요.
                        </p>
                        <div className="flex flex-wrap gap-2 pt-1 max-md:flex-col">
                          <ChunkyButton
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setStep(4)}
                          >
                            4단계 결과 점검 보기
                          </ChunkyButton>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </StudyCard>
            </div>
          </div>
        )}

        {/* STEP 4: 결과 점검 */}
        {step === 4 && (
          <StudyCard className="space-y-4 max-md:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">STEP 4. 학습 결과 정량 진단 및 취약 개념 점검</h2>
                <p className="text-xs text-slate-500">
                  숙달도 70% 미만 단원은 취약 단원으로 분류되어 5단계 동적 재계획의 우선 대상이 됩니다.
                </p>
              </div>
              <ChunkyButton
                type="button"
                variant="primary"
                size="sm"
                onClick={() => setStep(5)}
              >
                5단계 동적 일정 재조정으로 이동 →
              </ChunkyButton>
            </div>

            <StudyProgressBar
              current={totalCompletedCount}
              total={displayedCourseTasks.length}
              streak={activeCourse.streak}
              label="전체 미션"
            />

            <div className="grid gap-3 md:grid-cols-3">
              <StudyCard className="bg-slate-50 p-3.5">
                <p className="text-xs font-semibold text-slate-500">미션 이행률</p>
                <p className="mt-0.5 text-xl font-extrabold text-[#46A302]">
                  {displayedCourseTasks.length > 0
                    ? Math.round((totalCompletedCount / displayedCourseTasks.length) * 100)
                    : 0}
                  %
                </p>
              </StudyCard>
              <StudyCard className="bg-slate-50 p-3.5">
                <p className="text-xs font-semibold text-slate-500">힌트 요청 횟수</p>
                <p className="mt-0.5 text-xl font-extrabold text-[#1899D6]">
                  {activeCourse.hintCount}회
                </p>
              </StudyCard>
              <StudyCard className="bg-slate-50 p-3.5">
                <p className="text-xs font-semibold text-slate-500">취약 단원 수 (70% 미만)</p>
                <p className="mt-0.5 text-xl font-extrabold text-[#EA2B2B]">
                  {weakUnits.length}개
                </p>
              </StudyCard>
            </div>

            <div className="space-y-2.5">
              <h3 className="text-sm font-extrabold text-slate-800">단원별 숙달도(Mastery) 게이지</h3>
              {activeCourse.units.map((u) => {
                const isStrong = u.mastery >= 70;
                const displayWidth = u.mastery > 0 ? Math.max(8, u.mastery) : 0;
                return (
                  <StudyCard key={u.id} className="p-3.5">
                    <div className="mb-2 flex items-center justify-between text-xs font-bold max-md:flex-wrap max-md:gap-2">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <MathText
                          content={u.title}
                          className="inline text-slate-900 [&_p]:mb-0 [&_p]:inline"
                        />
                        {!isStrong && (
                          <span className="rounded-lg bg-[#FFDFE0] px-2 py-0.5 text-[10px] font-extrabold text-[#EA2B2B]">
                            보강 필요
                          </span>
                        )}
                      </span>
                      <span className="tabular-nums text-slate-600">
                        {u.mastery}% ({u.correct}/{u.attempts} 정답)
                      </span>
                    </div>
                    <div className="relative h-4 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className={`relative h-full rounded-full transition-all duration-500 ease-out ${
                          isStrong ? 'bg-[#58CC02]' : 'bg-[#FF4B4B]'
                        }`}
                        style={{ width: `${displayWidth}%` }}
                      >
                        {displayWidth > 0 && (
                          <div className="mx-2 mt-1 h-1 rounded-full bg-white/30" />
                        )}
                      </div>
                    </div>
                  </StudyCard>
                );
              })}
            </div>

            <div className="space-y-2.5">
              <h3 className="text-sm font-extrabold text-slate-800">
                취약 개념 오답노트 (사용자 검토 및 삭제 가능)
              </h3>
              {activeCourse.wrongNotes.length === 0 ? (
                <p className="text-xs text-slate-400">등록된 오답이 없습니다.</p>
              ) : (
                activeCourse.wrongNotes.map((w) => (
                  <StudyCard
                    key={w.id}
                    className="flex items-start justify-between gap-3 border-[#FFB2B2] bg-[#FFF5F5] p-3.5 text-xs max-md:flex-col"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="font-extrabold text-slate-900">
                        [{w.unitTitle}]{' '}
                        <MathText
                          content={w.concept}
                          className="inline [&_p]:mb-0 [&_p]:inline"
                        />
                      </p>
                      <MathText
                        content={w.question}
                        className="text-xs text-slate-700 [&_p]:mb-0"
                      />
                      <p className="text-[11px] font-semibold text-[#3B8702]">
                        출처: {w.sourceRef}
                      </p>
                    </div>
                    <ChunkyButton
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        updateActiveCourse((prev) => ({
                          ...prev,
                          wrongNotes: prev.wrongNotes.filter((item) => item.id !== w.id),
                        }))
                      }
                      className="shrink-0 whitespace-nowrap max-md:w-full"
                    >
                      검토 완료
                    </ChunkyButton>
                  </StudyCard>
                ))
              )}
            </div>
          </StudyCard>
        )}

        {/* STEP 5: 피드백 및 개선 (다중 과목 통합 동적 재계획) */}
        {step === 5 && (
          <div className="space-y-4">
            <StudyCard className="space-y-4 max-md:p-4">
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <h2 className="text-base font-extrabold text-slate-900">
                    STEP 5. 피드백 반영 및 잔여 일정 동적 재조정
                  </h2>
                  {activePlan && (
                    <span className="rounded-xl border border-[#BEE8FF] bg-[#F0FAFF] px-2.5 py-0.5 text-[11px] font-extrabold text-[#1899D6]">
                      현재 활성 v{activePlan.version}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  미완료 미션({displayedCourseTasks.filter((t) => !t.completed).length}건)과 숙달도
                  70% 미만 단원({weakUnits.length}개)을 반영해 전체 과목 잔여 일정을 재설계하며,
                  완료된 미션 이력은 100% 보존됩니다.
                </p>
              </div>

              <div className="flex flex-wrap gap-2 max-md:flex-col">
                <ChunkyButton
                  type="button"
                  variant="primary"
                  size="md"
                  onClick={() => void handleCalculateIntegratedDraft({ isReplan: true })}
                  disabled={planActionBusy}
                >
                  {planActionBusy
                    ? '통합 재계획 계산 중...'
                    : '다중 과목 동적 재계획 계산 (완료 이력 보존)'}
                </ChunkyButton>
                <ChunkyButton
                  type="button"
                  variant="outline"
                  size="md"
                  onClick={handleReplan}
                  disabled={!!loading}
                >
                  AI 재계획 사유·보조 제안 받기
                </ChunkyButton>
              </div>
            </StudyCard>

            {planDraft && activePlan && (
              <ReplanDiffModal
                mode="card"
                beforeMissions={activePlan.missions}
                afterMissions={planDraft.missions}
                baseVersion={planDraft.baseVersion}
                nextVersion={activePlan.version + 1}
                replanReason={replanSummary || undefined}
                courses={courseMetas}
                units={unitMetas}
                onApprove={() => void handleApproveIntegratedPlan(planDraft)}
                onReject={handleRejectIntegratedDraft}
                isSubmitting={planActionBusy}
              />
            )}

            {planDraft && (
              <PlanDraftReviewCard
                draft={planDraft}
                courses={courseMetas}
                units={unitMetas}
                aiExplanation={replanSummary || undefined}
                strategy={plannerStrategy}
                onApprove={(draft) => void handleApproveIntegratedPlan(draft)}
                onReject={handleRejectIntegratedDraft}
                onSelectAlternative={handleApplyShortageAlternative}
                onOpenDiff={activePlan ? () => setDiffModalOpen(true) : undefined}
                isSubmitting={planActionBusy}
                approveLabel="재계획 초안 승인 및 전체 과목 반영"
              />
            )}

            {proposedPlan && !planDraft && (
              <StudyCard className="space-y-3 border-[#BEE8FF] bg-[#F0FAFF] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-[#1899D6]">
                    [단일 과목 참고] AI 재조정 로드맵 제안
                  </h3>
                  <ChunkyButton
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={handleApproveReplan}
                  >
                    단일 과목 일정 반영 →
                  </ChunkyButton>
                </div>
                <MathText
                  content={replanSummary}
                  className="text-xs leading-relaxed text-slate-700"
                />
                <div className="space-y-2">
                  {proposedPlan.map((task) => (
                    <StudyCard key={task.id} className="p-3 text-xs">
                      <span className="mr-2 rounded-lg bg-[#F0FAFF] px-2 py-0.5 font-extrabold text-[#1899D6]">
                        {task.dateLabel}
                      </span>
                      <span className="font-bold text-slate-900">{task.unitTitle}</span> (
                      {task.intensity} · {task.estimatedMinutes}분)
                      <MathText
                        content={task.mission}
                        className="mt-1 text-slate-600 [&_p]:mb-0"
                      />
                    </StudyCard>
                  ))}
                </div>
              </StudyCard>
            )}
          </div>
        )}
      </main>

      <MobileBottomNav activeStep={step} onStepChange={setStep} />

      {activePlan && planDraft && (
        <ReplanDiffModal
          mode="modal"
          open={diffModalOpen}
          beforeMissions={activePlan.missions}
          afterMissions={planDraft.missions}
          baseVersion={planDraft.baseVersion}
          nextVersion={activePlan.version + 1}
          replanReason={replanSummary || undefined}
          courses={courseMetas}
          units={unitMetas}
          onClose={() => setDiffModalOpen(false)}
          onApprove={() => void handleApproveIntegratedPlan(planDraft)}
          onReject={handleRejectIntegratedDraft}
          isSubmitting={planActionBusy}
        />
      )}

      <QuizFeedbackBar
        status={showQuizFeedbackBar ? (isQuizCorrect ? 'correct' : 'wrong') : null}
        title={
          isQuizCorrect
            ? '정답입니다! 다음 단계 문제에 도전해 보세요.'
            : '오답입니다. 취약 개념 오답노트에 자동 등록되었습니다.'
        }
        explanation={currentQuiz?.explanation}
        sourceRef={currentQuiz?.sourceRef}
        disabled={!!loading}
        nextLabel={
          loading
            ? '출제 중...'
            : isQuizCorrect
              ? quizLevel < 3
                ? `Lv.${quizLevel + 1} 도전 →`
                : '4단계 결과 점검 →'
              : `Lv.${quizLevel} 다시 풀기`
        }
        onNext={() => {
          if (isQuizCorrect) {
            if (quizLevel < 3) {
              void handleGenerateQuiz((quizLevel + 1) as 2 | 3);
            } else {
              setStep(4);
            }
          } else {
            void handleGenerateQuiz(quizLevel);
          }
        }}
      />
    </div>
  );
}
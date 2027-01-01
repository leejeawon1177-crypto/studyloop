'use client';

import React, { useEffect } from 'react';

export type WorkspaceViewId =
  | 'onboarding'
  | 'dashboard'
  | 'courses'
  | 'materials'
  | 'pdf-viewer'
  | 'exams'
  | 'planner'
  | 'tutor'
  | 'quiz'
  | 'mastery'
  | 'replan'
  | 'history'
  | 'settings';

export type MobileNavStep = 1 | 2 | 3 | 4 | 5;

interface NavItemConfig {
  id: WorkspaceViewId;
  label: string;
  description: string;
  icon: (active: boolean) => React.ReactNode;
}

interface NavGroupConfig {
  title: string;
  items: readonly NavItemConfig[];
}

export const WORKSPACE_NAV_GROUPS: readonly NavGroupConfig[] = [
  {
    title: '시작 및 현황',
    items: [
      {
        id: 'onboarding',
        label: '초기 설정 · 안내',
        description: '학습 흐름과 초기 준비 체크리스트',
        icon: () => (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
            <circle cx="12" cy="12" r="8.5" />
            <circle cx="12" cy="12" r="4.2" />
          </svg>
        ),
      },
      {
        id: 'dashboard',
        label: '메인 대시보드',
        description: '오늘의 통합 미션과 전 과목 시험 현황',
        icon: () => (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
            <rect x="4" y="4" width="16" height="16" rx="2.5" />
            <rect x="9" y="9" width="6" height="6" rx="1" fill="currentColor" />
          </svg>
        ),
      },
    ],
  },
  {
    title: 'STAGE 1 · 목표 및 자료',
    items: [
      {
        id: 'courses',
        label: '과목 관리',
        description: '다중 전공 과목 등록·전환·삭제',
        icon: () => (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
            <rect x="4" y="5" width="16" height="14" rx="2" />
            <path d="M4 10h16M4 14.5h16" />
          </svg>
        ),
      },
      {
        id: 'materials',
        label: '강의자료 업로드',
        description: 'PDF·텍스트 입력 및 단원 구조화',
        icon: () => (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 16V5m0 0-4 4m4-4 4 4" />
            <path d="M5 17v2a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-2" />
          </svg>
        ),
      },
      {
        id: 'pdf-viewer',
        label: 'PDF 원문 열람',
        description: '업로드 자료 원문 보기 및 키워드 검색',
        icon: () => (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
            <rect x="4" y="5" width="16" height="14" rx="2" />
            <path d="M9.5 5v14M14.5 5v14" />
          </svg>
        ),
      },
      {
        id: 'exams',
        label: '시험 일정 · 범위',
        description: '과목별 시험일·차감시간·단원 가중치',
        icon: () => (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 13l4.5 4.5L19 7" />
          </svg>
        ),
      },
    ],
  },
  {
    title: 'STAGE 2-4 · 계획 및 학습',
    items: [
      {
        id: 'planner',
        label: '학습계획 · 캘린더',
        description: '전 과목 공통 가용시간·개인일정·초안 승인',
        icon: () => (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
            <rect x="4" y="5" width="16" height="15" rx="2" />
            <path d="M4 10h16M9 5v15M15 5v15M4 15h16" />
          </svg>
        ),
      },
      {
        id: 'tutor',
        label: 'AI 스캐폴딩 튜터',
        description: '정답 차단 기반 단계적 개념 힌트',
        icon: () => (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
            <path d="M12 3.5 20.5 12 12 20.5 3.5 12 12 3.5Z" />
            <path d="M12 7.5 16.5 12 12 16.5 7.5 12 12 7.5Z" fill="currentColor" />
          </svg>
        ),
      },
      {
        id: 'quiz',
        label: '적응형 퀴즈',
        description: 'Lv.1~3 난이도별 개념 점검 및 자동 오답노트',
        icon: () => (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="m16.5 4.5 3 3L9 18l-4 1 1-4L16.5 4.5Z" />
          </svg>
        ),
      },
      {
        id: 'mastery',
        label: '숙달도 · 취약점',
        description: '단원별 숙달도 게이지 및 오답노트 관리',
        icon: () => (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
            <circle cx="12" cy="12" r="8" />
            <path d="M12 4v8l5.6 5.6" strokeLinecap="round" />
          </svg>
        ),
      },
    ],
  },
  {
    title: 'STAGE 5 · 순환 및 관리',
    items: [
      {
        id: 'replan',
        label: '계획 변경 검토',
        description: '완료 이력 보존 동적 재계획 및 Diff 비교',
        icon: () => (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 12a8 8 0 1 1-2.3-5.6" />
            <path d="M20 4v5h-5" />
          </svg>
        ),
      },
      {
        id: 'history',
        label: '학습 기록 · 파일럿',
        description: '완료 미션 누적 타임라인과 학습 통계',
        icon: () => (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
            <rect x="4" y="5" width="16" height="14" rx="2" />
            <path d="M8 5v14M12 5v14M16 5v14" />
          </svg>
        ),
      },
      {
        id: 'settings',
        label: '알림 · 개인정보',
        description: '리마인드 알림·Discord·데이터 백업 및 개인정보',
        icon: () => (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="3.2" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09c-.66 0-1.25.4-1.51 1Z" />
          </svg>
        ),
      },
    ],
  },
];

export function getViewMeta(view: WorkspaceViewId): NavItemConfig {
  for (const group of WORKSPACE_NAV_GROUPS) {
    const found = group.items.find((item) => item.id === view);
    if (found) return found;
  }
  return WORKSPACE_NAV_GROUPS[0].items[1];
}

export function viewToMobileStep(view: WorkspaceViewId): MobileNavStep {
  switch (view) {
    case 'onboarding':
    case 'courses':
    case 'materials':
    case 'pdf-viewer':
    case 'exams':
      return 1;
    case 'planner':
      return 2;
    case 'dashboard':
    case 'tutor':
    case 'quiz':
      return 3;
    case 'mastery':
      return 4;
    case 'replan':
    case 'history':
    case 'settings':
      return 5;
  }
}

export function mobileStepToView(step: MobileNavStep): WorkspaceViewId {
  switch (step) {
    case 1:
      return 'materials';
    case 2:
      return 'planner';
    case 3:
      return 'dashboard';
    case 4:
      return 'mastery';
    case 5:
      return 'replan';
  }
}

export interface WorkspaceSidebarProps {
  activeView: WorkspaceViewId;
  onSelectView: (view: WorkspaceViewId) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  badges?: Partial<Record<WorkspaceViewId, string | number>>;
  activeCourseTitle?: string;
  activePlanVersion?: number | null;
}

export default function WorkspaceSidebar({
  activeView,
  onSelectView,
  mobileOpen,
  onCloseMobile,
  badges = {},
  activeCourseTitle,
  activePlanVersion,
}: WorkspaceSidebarProps) {
  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const handleSelect = (id: WorkspaceViewId) => {
    onSelectView(id);
    onCloseMobile();
  };

  const navContent = (
    <div className="flex h-full flex-col bg-white">
      {/* 브랜드 영역 */}
      <div className="flex items-center justify-between border-b border-slate-200/80 px-5 py-4">
        <button
          type="button"
          onClick={() => handleSelect('dashboard')}
          className="flex items-center gap-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1d4ed8]"
        >
          <span
            aria-hidden="true"
            className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#111827] text-xs font-extrabold tracking-tight text-white"
          >
            SL
          </span>
          <div className="min-w-0">
            <p className="text-sm font-extrabold tracking-tight text-slate-900">StudyLoop</p>
            <p className="truncate text-[11px] font-medium text-slate-500">
              {activePlanVersion ? `통합 계획 v${activePlanVersion}` : '전공 학습 워크스페이스'}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="메뉴 닫기"
          className="flex size-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 md:hidden"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>

      {/* 네비게이션 그룹 목록 */}
      <nav aria-label="워크스페이스 메뉴" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {WORKSPACE_NAV_GROUPS.map((group) => (
          <div key={group.title} className="space-y-1">
            <p className="px-3 pb-1 text-[11px] font-semibold tracking-wide text-slate-400">
              {group.title}
            </p>
            {group.items.map((item) => {
              const isActive = activeView === item.id;
              const badge = badges[item.id];
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => handleSelect(item.id)}
                  className={`flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-left text-[13.5px] transition-colors max-md:min-h-11 ${
                    isActive
                      ? 'bg-[#EEF5FF] font-bold text-[#1D4ED8]'
                      : 'font-semibold text-slate-800 hover:bg-slate-100/80 hover:text-slate-950'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <span
                      className={`shrink-0 ${
                        isActive ? 'text-[#1D4ED8]' : 'text-slate-600'
                      }`}
                    >
                      {item.icon(isActive)}
                    </span>
                    <span className="truncate">{item.label}</span>
                  </span>
                  {badge !== undefined && badge !== '' && (
                    <span
                      className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                        isActive
                          ? 'bg-white/90 text-[#1D4ED8]'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* 하단 현재 과목 요약 */}
      {activeCourseTitle && (
        <div className="border-t border-slate-200/80 px-4 py-3 text-xs">
          <p className="text-[10px] font-semibold text-slate-400">현재 선택 과목</p>
          <p className="mt-0.5 truncate font-bold text-slate-800">{activeCourseTitle}</p>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* 데스크톱 고정 좌측 사이드바 */}
      <aside className="hidden md:sticky md:top-0 md:flex md:h-screen md:w-64 md:shrink-0 md:flex-col md:border-r md:border-slate-200/90 md:bg-white">
        {navContent}
      </aside>

      {/* 모바일 슬라이드오버 드로어 (MobileBottomNav z-40 위 z-50) */}
      {mobileOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="전체 메뉴"
          className="fixed inset-0 z-50 flex bg-slate-900/40 backdrop-blur-[1px] md:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) onCloseMobile();
          }}
        >
          <div className="h-full w-72 max-w-[85vw] pb-[env(safe-area-inset-bottom)] shadow-2xl">
            {navContent}
          </div>
        </div>
      )}
    </>
  );
}

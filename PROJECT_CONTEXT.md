# StudyLoop 개발 지도

버전과 실행 명령은 현재 커밋의 [package.json](package.json)에서 확인한다.

| 영역 | 먼저 볼 파일 | 함께 확인할 부분 |
| --- | --- | --- |
| 화면 통합 | [page.tsx](src/app/page.tsx) | 모바일 하단 메뉴와 퀴즈 피드백 영역의 겹침 |
| 학습 계획 | [planner.ts](src/lib/planner.ts), [plannerAdapter.ts](src/lib/plannerAdapter.ts) | [계획 UI](src/components/planner), [테스트](tests) |
| 계획 저장 | [planStore.ts](src/lib/planStore.ts) | [Supabase 안내](supabase/README.md), [마이그레이션](supabase/migrations) |
| AI 요청 | [route.ts](src/app/api/agent/route.ts) | [타입](src/types/agent.ts), [모델 연동](src/lib/gemini.ts) |

파일 위치는 변경될 수 있다. 실제 구현과 데이터베이스 반영 여부는 별도로 확인한다. 검증 시 실사용자 데이터와 유료 모델 호출은 피한다.

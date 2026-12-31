import { NextRequest, NextResponse } from 'next/server';
import { callGemini, parseJsonSafe } from '@/lib/gemini';
import type { DailyTask, QuizQuestion, UnitItem } from '@/types/agent';

export const maxDuration = 60;

const RATE_WINDOW_MS = 10 * 60 * 1000; // 10분
const RATE_LIMIT_MAX = 30; // IP당 10분 30회 제한
const rateStore = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(req: NextRequest): boolean {
  const forwarded = req.headers.get('x-forwarded-for');
  const ip = forwarded ? forwarded.split(',')[0].trim() : 'local';
  const now = Date.now();
  const record = rateStore.get(ip);

  if (!record || now > record.resetAt) {
    rateStore.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }

  if (record.count >= RATE_LIMIT_MAX) {
    return false;
  }

  record.count += 1;
  return true;
}

export async function POST(req: NextRequest) {
  try {
    if (!checkRateLimit(req)) {
      return NextResponse.json(
        { error: '요청 횟수가 너무 많습니다. 잠시 후 다시 시도해 주세요. (10분당 30회 제한)' },
        { status: 429 }
      );
    }

    const body = await req.json();
    const { action } = body;

    if (action === 'analyze_goal') {
      const { subject, examTrend, materialText, pdfBase64 } = body;
      const pdfNotesField = pdfBase64
        ? `,
  "extractedNotes": "첨부 PDF의 페이지별 핵심 개념·정의·공식 요약 텍스트 (최대 4000자, 새로고침 후에도 튜터와 퀴즈 출제에 참조할 수 있도록 구체적으로 작성)"`
        : '';

      const raw = await callGemini({
        systemInstruction:
          '너는 대학 전공심화 학습 설계 AI 에이전트다. 반드시 사용자가 제공한 학습자료(PDF 또는 텍스트)에 근거해 단원별 핵심 개념, 중요도, 난이도를 구조화하라. 자료에 없는 내용은 지어내지 마라.',
        prompt: `
[과목명] ${subject || '미지정'}
[교수 출제 경향 및 시험 정보] ${examTrend || '일반 전공 시험'}
[텍스트 자료]
${materialText ? materialText.slice(0, 15000) : '(첨부 PDF 참조)'}

위 자료를 바탕으로 3~6개의 핵심 학습 단원을 추출해 아래 JSON 형식으로만 반환하라:
{
  "units": [
    {
      "id": "u1",
      "title": "단원명",
      "importance": "상" | "중" | "하",
      "difficulty": "상" | "중" | "하",
      "keyConcepts": ["핵심개념1", "핵심개념2", "핵심개념3"]
    }
  ]${pdfNotesField}
}`,
        pdfBase64,
        expectJson: true,
      });

      const parsed = parseJsonSafe<{
        units: Array<Omit<UnitItem, 'mastery' | 'attempts' | 'correct'>>;
        extractedNotes?: string;
      }>(raw);

      const units: UnitItem[] = (parsed.units || []).map((u, idx) => ({
        id: u.id || `u${idx + 1}`,
        title: u.title,
        importance: u.importance || '중',
        difficulty: u.difficulty || '중',
        keyConcepts: Array.isArray(u.keyConcepts) ? u.keyConcepts : [],
        mastery: 0,
        attempts: 0,
        correct: 0,
      }));

      const extractedNotes =
        typeof parsed.extractedNotes === 'string'
          ? parsed.extractedNotes.slice(0, 4000)
          : '';

      return NextResponse.json({ units, extractedNotes });
    }

    if (action === 'generate_plan') {
      const { subject, daysLeft, dailyHours, examTrend, units } = body;
      const targetDays = Math.max(1, Math.min(Number(daysLeft) || 7, 14));

      const raw = await callGemini({
        systemInstruction:
          '너는 대학생 시험 대비 학습계획 수립 에이전트다. 단원의 중요도와 난이도를 반영해 현실적인 일일 학습 미션과 강도를 배분하라.',
        prompt: `
[과목] ${subject}
[남은 일수] ${daysLeft}일 (우선 향후 ${targetDays}일치 로드맵 생성)
[일일 가용 시간] ${dailyHours}시간
[출제 경향] ${examTrend}
[확정된 단원 목록]
${JSON.stringify(units, null, 2)}

각 날짜(dayOffset 0부터 시작)별로 1~2개의 구체적인 일일 학습 미션을 생성해 아래 JSON 형식으로만 반환하라:
{
  "plan": [
    {
      "id": "t1",
      "dayOffset": 0,
      "dateLabel": "Day 1 (오늘)",
      "unitId": "u1",
      "unitTitle": "단원명",
      "intensity": "집중" | "보통" | "복습",
      "mission": "구체적인 학습 활동 및 할당량",
      "estimatedMinutes": 45
    }
  ]
}`,
        expectJson: true,
      });

      const parsed = parseJsonSafe<{
        plan: Array<Omit<DailyTask, 'completed'>>;
      }>(raw);

      const plan: DailyTask[] = (parsed.plan || []).map((t, idx) => ({
        ...t,
        id: t.id || `t${idx + 1}`,
        completed: false,
      }));

      return NextResponse.json({ plan });
    }

    if (action === 'scaffold_tutor') {
      const { subject, question, materialText, pdfBase64, history } = body;

      const raw = await callGemini({
        systemInstruction: `너는 정답을 절대 직접 알려주지 않는 '스캐폴딩 학습 튜터 에이전트'다.
[절대 규칙]
1. 사용자가 문제 풀이나 정답을 요구해도 최종 정답이나 완성된 풀이 코드를 절대 바로 출력하지 마라.
2. 반드시 제공된 학습자료(PDF 또는 텍스트) 안에서 어떤 핵심 개념이 쓰였는지 찾고, 출처(페이지 번호 또는 섹션명)를 명시하라. 자료에 없으면 "업로드된 자료에서 직접 근거를 찾지 못함"이라고 명시하라.
3. 다음 순서로 답변을 구성하라:
  - ① 관련 핵심 개념 안내
  - ② 이 문제에 개념이 어떻게 응용되었는지 방향 힌트
  - ③ 사용자가 스스로 첫 단계를 계산하거나 설명해 볼 수 있는 짧은 유도 질문 1개`,
        prompt: `
[과목] ${subject}
[텍스트 자료]
${materialText ? materialText.slice(0, 12000) : '(첨부 PDF 참조)'}
[최근 대화 맥락]
${JSON.stringify((history || []).slice(-4))}
[사용자 질문]
${question}

아래 JSON 형식으로만 반환하라:
{
  "coreConcept": "적용된 핵심 개념 명칭",
  "sourceRef": "예: 강의자료 p.12 또는 2장 열역학 제2법칙 (근거 없으면 '자료 내 직접 출처 없음')",
  "reply": "정답을 숨긴 스캐폴딩 안내 및 유도 질문"
}`,
        pdfBase64,
        expectJson: true,
      });

      const parsed = parseJsonSafe<{
        coreConcept: string;
        sourceRef: string;
        reply: string;
      }>(raw);

      return NextResponse.json(parsed);
    }

    if (action === 'generate_quiz') {
      const { subject, unit, level, examTrend, materialText, pdfBase64 } = body;
      const levelDesc =
        level === 1
          ? 'Lv.1 기초 개념 확인 (정의·기본 원리 이해 여부 점검)'
          : level === 2
            ? 'Lv.2 개념 응용 (조건 변화·공식 적용·사례 판단)'
            : 'Lv.3 시험 대비 심화 (복합 개념 추론·출제 경향 반영)';

      const raw = await callGemini({
        systemInstruction:
          '너는 대학 전공 적응형 퀴즈 출제 에이전트다. 반드시 업로드된 학습자료에 근거해 객관식 4지선다 1문항을 출제하고 원문 출처를 명시하라.',
        prompt: `
[과목] ${subject}
[대상 단원] ${JSON.stringify(unit)}
[난이도] ${levelDesc}
[교수 출제 경향] ${examTrend}
[텍스트 자료]
${materialText ? materialText.slice(0, 12000) : '(첨부 PDF 참조)'}

아래 JSON 형식으로만 반환하라:
{
  "unitTitle": "${unit?.title || ''}",
  "level": ${level},
  "question": "문제 본문",
  "options": ["보기1", "보기2", "보기3", "보기4"],
  "answerIndex": 0,
  "concept": "이 문제가 평가하는 핵심 개념",
  "explanation": "정답의 논리적 근거와 오답 함정 설명",
  "sourceRef": "예: 강의자료 p.5 / 단원 핵심개념"
}`,
        pdfBase64,
        expectJson: true,
      });

      const quiz = parseJsonSafe<QuizQuestion>(raw);
      return NextResponse.json({ quiz });
    }

    if (action === 'replan') {
      const { subject, daysLeft, dailyHours, units, incompleteTasks, wrongNotes } =
        body;
      const targetDays = Math.max(1, Math.min(Number(daysLeft) || 5, 10));

      const raw = await callGemini({
        systemInstruction:
          '너는 성과 연동형 동적 재계획(Dynamic Re-planning) 에이전트다. 숙달도 70% 미만 취약 단원과 미완료 할당량을 최우선으로 재배치해 잔여 시험 일정을 재설계하라.',
        prompt: `
[과목] ${subject}
[잔여 일수] ${daysLeft}일 (향후 ${targetDays}일 재설계)
[일일 가용 시간] ${dailyHours}시간
[단원별 현재 숙달도 (70 미만은 취약 단원)]
${JSON.stringify(units, null, 2)}
[미완료 미션]
${JSON.stringify(incompleteTasks, null, 2)}
[취약 개념 오답노트]
${JSON.stringify((wrongNotes || []).slice(0, 10), null, 2)}

숙달도가 70% 이상인 단원은 비중을 줄이고, 70% 미만 단원과 미완료 분량을 앞당겨 복습·기초 퀴즈 세션을 편성하라.
아래 JSON 형식으로만 반환하라:
{
  "summary": "어떤 취약 단원과 미완료 분량을 어떻게 재배치했는지 2~3문장 요약",
  "plan": [
    {
      "id": "rt1",
      "dayOffset": 0,
      "dateLabel": "재조정 Day 1 (오늘)",
      "unitId": "u1",
      "unitTitle": "단원명",
      "intensity": "집중" | "보통" | "복습",
      "mission": "보강 학습 미션",
      "estimatedMinutes": 40
    }
  ]
}`,
        expectJson: true,
      });

      const parsed = parseJsonSafe<{
        summary: string;
        plan: Array<Omit<DailyTask, 'completed'>>;
      }>(raw);

      const plan: DailyTask[] = (parsed.plan || []).map((t, idx) => ({
        ...t,
        id: t.id || `rt${idx + 1}`,
        completed: false,
      }));

      return NextResponse.json({ summary: parsed.summary, plan });
    }

    if (action === 'send_reminder') {
      const { webhookUrl, subject, remainingCount, estimatedMinutes, streak } =
        body;

      if (
        typeof webhookUrl !== 'string' ||
        (!webhookUrl.startsWith('https://discord.com/api/webhooks/') &&
          !webhookUrl.startsWith('https://discordapp.com/api/webhooks/'))
      ) {
        return NextResponse.json(
          { error: '유효한 Discord Webhook URL이 아닙니다.' },
          { status: 400 }
        );
      }

      const content = `📚 **[StudyLoop 학습 리마인드]**\n• 과목: ${subject || '전공 시험 대비'}\n• 남은 오늘의 미션: **${remainingCount}건** (예상 소요 약 ${estimatedMinutes}분)\n• 현재 연속 학습(Streak): **${streak}일**\n지금 완료해서 연속 기록을 유지하세요.`;

      const hookRes = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      });

      if (!hookRes.ok) {
        return NextResponse.json(
          { error: `Discord 전송 실패 (${hookRes.status})` },
          { status: 500 }
        );
      }

      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: '알 수 없는 action입니다.' }, { status: 400 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : '서버 처리 중 오류가 발생했습니다.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
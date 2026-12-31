export type Level3 = '상' | '중' | '하';
export type Intensity = '집중' | '보통' | '복습';

export interface UnitItem {
  id: string;
  title: string;
  importance: Level3;
  difficulty: Level3;
  keyConcepts: string[];
  mastery: number; // 0 ~ 100
  attempts: number;
  correct: number;
}

export interface DailyTask {
  id: string;
  dayOffset: number;
  dateLabel: string;
  unitId: string;
  unitTitle: string;
  intensity: Intensity;
  mission: string;
  estimatedMinutes: number;
  completed: boolean;
}

export interface WrongNote {
  id: string;
  unitTitle: string;
  concept: string;
  question: string;
  sourceRef: string;
  createdAt: string;
}

export interface TutorMessage {
  role: 'user' | 'assistant';
  content: string;
  coreConcept?: string;
  sourceRef?: string;
  timestamp: string;
}

export interface QuizQuestion {
  unitTitle: string;
  level: 1 | 2 | 3;
  question: string;
  options: string[];
  answerIndex: number;
  concept: string;
  explanation: string;
  sourceRef: string;
}

export interface AgentState {
  id: string;
  subject: string;
  examDate: string;
  dailyHours: number;
  examTrend: string;
  materialText: string;
  materialFileName: string;
  units: UnitItem[];
  plan: DailyTask[];
  streak: number;
  lastStudiedDate: string;
  wrongNotes: WrongNote[];
  tutorHistory: TutorMessage[];
  hintCount: number;
  webhookUrl: string;
}
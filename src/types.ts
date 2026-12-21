export type VoiceId = 'Kore' | 'Puck' | 'Zephyr' | 'Fenrir';

export type TrackId = 'daily' | 'soccer';

export type SceneId = 'pitch' | 'locker' | 'dorm' | 'classroom' | 'cafe' | 'airport';

export interface VoiceOption {
  id: VoiceId;
  name: string;
  koreanTitle: string;
  description: string;
  sampleLine: string;
  sampleKo: string;
  recommendedFor: string;
  accentColor: string;
}

export interface KeyPhrase {
  en: string;
  ko: string;
  pron: string;
  context?: string;
}

export interface Scenario {
  id: string;
  track: TrackId;
  level: 1 | 2 | 3 | 4;
  title: string;
  subtitle: string;
  scene: SceneId;
  role: string;
  goal: string;
  keyPhrases: KeyPhrase[];
  starterHint: string;
}

export interface LevelInfo {
  level: 1 | 2 | 3 | 4;
  track: TrackId;
  title: string;
  schoolEquivalent: string;
  summary: string;
  testScenario: {
    title: string;
    scene: SceneId;
    role: string;
    goal: string;
    keyPhrases: string[];
  };
}

export interface ChatTurn {
  id: string;
  role: 'teacher' | 'student';
  text: string;
  koreanMeaning?: string;
  tip?: string;
}

export interface SuggestionOption {
  en: string;
  ko: string;
}

export interface TestEvaluationReport {
  id?: string;
  track: TrackId;
  level: 1 | 2 | 3 | 4;
  passed: boolean;
  score: number;
  stars: number;
  teacherName: string;
  praiseEffort: string;
  praiseGrowth: string;
  weakSummary: string;
  weakFixes: string[];
  practicePhrases: string[];
  teacherClosing: string;
  createdAtMs: number;
}

export interface StudentProfile {
  userId: string;
  nickname: string;
  selectedVoice: VoiceId;
  dailyUnlockedLevel: number;
  soccerUnlockedLevel: number;
  completedScenarios: string[];
  totalSessions: number;
}

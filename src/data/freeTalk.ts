import type { KeyPhrase, SceneId, TrackId } from '../types';

export interface FreeTalkTopic {
  id: string;
  emoji: string;
  title: string;
  titleEn: string;
  description: string;
  scene: SceneId;
  track: TrackId;
  /** English hint passed to the AI about what this conversation is about. */
  topicHint: string;
  role: string;
  goal: string;
  keyPhrases: KeyPhrase[];
}

export const FREE_TALK_ROLE = 'a warm, curious conversation buddy';

export const FREE_TALK_TOPICS: FreeTalkTopic[] = [
  {
    id: 'school-day',
    emoji: '🏫',
    title: '오늘 학교 이야기',
    titleEn: 'My School Day',
    description: '오늘 있었던 일, 재밌는 수업, 급식, 친구 이야기',
    scene: 'classroom',
    track: 'daily',
    topicHint: 'how school is going, fun classes, school lunch, friends, funny moments today',
    role: FREE_TALK_ROLE,
    goal: 'chat freely about school life and today’s stories',
    keyPhrases: [
      { en: 'Today was a fun day at school.', ko: '오늘 학교에서 재미있는 하루였어.', pron: '투데이 워즈 어 펀 데이 앳 스쿨.' },
      { en: 'My favorite subject is music.', ko: '내가 제일 좋아하는 과목은 음악이야.', pron: '마이 페이버릿 서브젝트 이즈 뮤직.' },
      { en: 'I played soccer with my friends at lunch.', ko: '점심시간에 친구들이랑 축구했어.', pron: '아이 플레이드 사커 위드 마이 프렌즈 앳 런치.' },
      { en: 'How was your day?', ko: '오늘 하루 어땠어?', pron: '하우 워즈 유어 데이?' },
    ],
  },
  {
    id: 'favorite-player',
    emoji: '⭐',
    title: '좋아하는 축구 선수',
    titleEn: 'My Favorite Player',
    description: '존경하는 선수, 좋아하는 이유, 닮고 싶은 플레이',
    scene: 'pitch',
    track: 'soccer',
    topicHint: 'favorite soccer players, why they are inspiring, their skills, who the student wants to play like',
    role: FREE_TALK_ROLE,
    goal: 'chat freely about favorite soccer players and dreams on the pitch',
    keyPhrases: [
      { en: 'My favorite player is Son Heung-min.', ko: '내가 제일 좋아하는 선수는 손흥민이야.', pron: '마이 페이버릿 플레이어 이즈 손흥민.' },
      { en: 'I like his speed and shooting.', ko: '나는 그의 스피드와 슈팅을 좋아해.', pron: '아이 라이크 히즈 스피드 앤 슈팅.' },
      { en: 'He never gives up.', ko: '그는 절대 포기하지 않아.', pron: '히 네버 기브즈 업.' },
      { en: 'Who is your favorite player?', ko: '네가 제일 좋아하는 선수는 누구야?', pron: '후 이즈 유어 페이버릿 플레이어?' },
    ],
  },
  {
    id: 'match-story',
    emoji: '⚽',
    title: '최근 경기 이야기',
    titleEn: 'Match Day Talk',
    description: '어제 본 경기, 인상적인 골, 우리 팀 이야기',
    scene: 'locker',
    track: 'soccer',
    topicHint: 'recent matches the student watched or played, exciting goals, team results, favorite moments',
    role: FREE_TALK_ROLE,
    goal: 'chat freely about matches, goals, and team stories',
    keyPhrases: [
      { en: 'I watched a great match yesterday.', ko: '어제 멋진 경기를 봤어.', pron: '아이 와치드 어 그레이트 매치 예스터데이.' },
      { en: 'The winning goal was amazing!', ko: '결승골이 정말 대단했어!', pron: '더 위닝 골 워즈 어메이징!' },
      { en: 'My team won two to one.', ko: '우리 팀이 2 대 1로 이겼어.', pron: '마이 팀 원 투 투 원.' },
      { en: 'Did you watch the game?', ko: '그 경기 봤어?', pron: '디드 유 와치 더 게임?' },
    ],
  },
  {
    id: 'europe-travel',
    emoji: '✈️',
    title: '유럽 여행',
    titleEn: 'Travel to Europe',
    description: '가 보고 싶은 나라, 축구 경기장, 맛있는 음식',
    scene: 'airport',
    track: 'daily',
    topicHint: 'traveling to Europe, countries and stadiums the student wants to visit, local food, travel plans',
    role: FREE_TALK_ROLE,
    goal: 'chat freely about travel dreams and European adventures',
    keyPhrases: [
      { en: 'I want to travel to Spain.', ko: '나는 스페인에 가 보고 싶어.', pron: '아이 원트 투 트래블 투 스페인.' },
      { en: 'I want to watch a real soccer match.', ko: '진짜 축구 경기를 보고 싶어.', pron: '아이 원트 투 와치 어 리얼 사커 매치.' },
      { en: 'Have you been to Europe?', ko: '유럽에 가 본 적 있어?', pron: '해브 유 빈 투 유럽?' },
      { en: 'The food there looks delicious.', ko: '거기 음식은 정말 맛있어 보여.', pron: '더 푸드 데어 룩스 딜리셔스.' },
    ],
  },
  {
    id: 'food-snacks',
    emoji: '🍕',
    title: '좋아하는 음식 · 간식',
    titleEn: 'Yummy Food & Snacks',
    description: '제일 좋아하는 메뉴, 매운 음식, 디저트 이야기',
    scene: 'cafe',
    track: 'daily',
    topicHint: 'favorite foods and snacks, sweet and spicy food, meals with family, food the student wants to try',
    role: FREE_TALK_ROLE,
    goal: 'chat freely about favorite foods and snacks',
    keyPhrases: [
      { en: 'My favorite food is pizza.', ko: '내가 제일 좋아하는 음식은 피자야.', pron: '마이 페이버릿 푸드 이즈 피자.' },
      { en: 'I love ice cream in summer.', ko: '여름엔 아이스크림이 제일 좋아.', pron: '아이 러브 아이스크림 인 서머.' },
      { en: 'Can you eat spicy food?', ko: '매운 음식 먹을 수 있어?', pron: '캔 유 잇 스파이시 푸드?' },
      { en: 'What is your favorite snack?', ko: '네가 제일 좋아하는 간식은 뭐야?', pron: '왓 이즈 유어 페이버릿 스낵?' },
    ],
  },
  {
    id: 'my-dream',
    emoji: '🌟',
    title: '나의 꿈 이야기',
    titleEn: 'My Big Dream',
    description: '유럽 무대, 되고 싶은 선수, 앞으로의 목표',
    scene: 'pitch',
    track: 'soccer',
    topicHint: 'the student’s dream of playing soccer in Europe, daily practice, goals for the future, role models',
    role: FREE_TALK_ROLE,
    goal: 'chat freely about dreams, goals, and daily practice',
    keyPhrases: [
      { en: 'My dream is to play in Europe.', ko: '내 꿈은 유럽에서 뛰는 거야.', pron: '마이 드림 이즈 투 플레이 인 유럽.' },
      { en: 'I practice every day after school.', ko: '나는 방과 후에 매일 연습해.', pron: '아이 프랙티스 에브리 데이 애프터 스쿨.' },
      { en: 'I want to be a great striker.', ko: '나는 훌륭한 공격수가 되고 싶어.', pron: '아이 원트 투 비 어 그레이트 스트라이커.' },
      { en: 'What is your dream?', ko: '너의 꿈은 뭐야?', pron: '왓 이즈 유어 드림?' },
    ],
  },
];

export function getFreeTalkTopic(id: string): FreeTalkTopic | undefined {
  return FREE_TALK_TOPICS.find((topic) => topic.id === id);
}

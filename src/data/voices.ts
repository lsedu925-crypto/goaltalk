import type { SceneId, VoiceOption } from '../types';

export const VOICE_OPTIONS: VoiceOption[] = [
  {
    id: 'Kore',
    name: 'Ms. Clara',
    koreanTitle: '클라라 선생님',
    description: '따뜻하고 또렷한 발음으로 천천히 알려주는 초등 영어 선생님',
    sampleLine: 'Hello! Great job practicing today. Let us try one more sentence together!',
    sampleKo: '안녕! 오늘 연습 정말 잘했어. 같이 한 문장 더 해볼까?',
    recommendedFor: '기초 · 실생활',
    accentColor: '#1d4ed8',
  },
  {
    id: 'Puck',
    name: 'Coach Liam',
    koreanTitle: '리암 코치님',
    description: '밝고 에너지 넘치게 응원해 주는 유스 축구 코치님',
    sampleLine: 'Hey champ! Head up, call for the ball, and enjoy the game!',
    sampleKo: '야, 챔피언! 고개 들고, 패스 달라고 크게 외치고, 경기를 즐기자!',
    recommendedFor: '훈련 · 경기장',
    accentColor: '#15803d',
  },
  {
    id: 'Zephyr',
    name: 'Ms. Maya',
    koreanTitle: '마야 멘토님',
    description: '친근하고 자연스럽게 대화하는 밝은 영어 멘토',
    sampleLine: 'Hi! Do you want to grab a snack after practice today?',
    sampleKo: '안녕! 오늘 훈련 끝나고 같이 간식 먹으러 갈래?',
    recommendedFor: '친구 · 숙소',
    accentColor: '#0f766e',
  },
  {
    id: 'Fenrir',
    name: 'Coach Marcus',
    koreanTitle: '마커스 감독님',
    description: '차분하고 믿음직한 유럽 유스 아카데미 감독님',
    sampleLine: 'Stay calm on the ball. Keep working hard, I believe in you.',
    sampleKo: '공 잡았을 때 침착해. 계속 열심히 해, 나는 널 믿는다.',
    recommendedFor: '전술 · 인터뷰',
    accentColor: '#374151',
  },
];

export interface SceneMeta {
  id: SceneId;
  label: string;
  imageUrl: string;
  gradientFallback: string;
  scrimClass: string;
}

export const SCENE_CATALOG: Record<SceneId, SceneMeta> = {
  pitch: {
    id: 'pitch',
    label: '유럽 축구 훈련장',
    imageUrl: '/src/assets/images/bg_soccer_pitch_1797849881539.jpg',
    gradientFallback: 'linear-gradient(135deg, #14532d 0%, #15803d 55%, #0f172a 100%)',
    scrimClass: 'bg-gradient-to-b from-[#0b1b12]/72 via-[#0b1b12]/48 to-[#0b1b12]/80',
  },
  locker: {
    id: 'locker',
    label: '팀 라커룸',
    imageUrl: '/src/assets/images/bg_locker_room_1797849883735.jpg',
    gradientFallback: 'linear-gradient(135deg, #1e293b 0%, #334155 55%, #0f172a 100%)',
    scrimClass: 'bg-gradient-to-b from-[#111827]/72 via-[#111827]/52 to-[#111827]/82',
  },
  dorm: {
    id: 'dorm',
    label: '축구 아카데미 숙소',
    imageUrl: '/src/assets/images/bg_soccer_dorm_1797849882547.jpg',
    gradientFallback: 'linear-gradient(135deg, #1e3a5f 0%, #2b4c7e 55%, #0f172a 100%)',
    scrimClass: 'bg-gradient-to-b from-[#111d2b]/70 via-[#111d2b]/48 to-[#111d2b]/80',
  },
  classroom: {
    id: 'classroom',
    label: '국제학교 교실',
    imageUrl: '/src/assets/images/bg_school_classroom_1797849879865.jpg',
    gradientFallback: 'linear-gradient(135deg, #1e3a8a 0%, #1d4ed8 55%, #0f172a 100%)',
    scrimClass: 'bg-gradient-to-b from-[#111c2d]/72 via-[#111c2d]/50 to-[#111c2d]/82',
  },
  cafe: {
    id: 'cafe',
    label: '동네 베이커리 · 카페',
    imageUrl: '/src/assets/images/bg_cafe_shop_1797849883310.jpg',
    gradientFallback: 'linear-gradient(135deg, #451a03 0%, #78350f 55%, #1c1917 100%)',
    scrimClass: 'bg-gradient-to-b from-[#231811]/74 via-[#231811]/52 to-[#231811]/82',
  },
  airport: {
    id: 'airport',
    label: '유럽 거리 · 기차역',
    imageUrl: '/src/assets/images/bg_airport_street_1797849884852.jpg',
    gradientFallback: 'linear-gradient(135deg, #0c4a6e 0%, #0369a1 55%, #0f172a 100%)',
    scrimClass: 'bg-gradient-to-b from-[#0d1f2d]/70 via-[#0d1f2d]/48 to-[#0d1f2d]/80',
  },
};

export function getVoiceById(id: string): VoiceOption {
  return VOICE_OPTIONS.find((v) => v.id === id) || VOICE_OPTIONS[0];
}

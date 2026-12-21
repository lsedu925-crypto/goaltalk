import { FREE_TALK_TOPICS } from '../data/freeTalk';
import type { KeyPhrase, SceneId, SuggestionOption, TrackId, VoiceId } from '../types';
import type { TeacherReply } from './chat';

/**
 * Instant, client-side opening lines (0 ms).
 *
 * The very first teacher line of a session never waits on the network: it is
 * composed right here from the scene / topic / teacher persona / level /
 * student nickname, shown immediately and spoken at once. From the student's
 * first reply onward the AI takes over (with the opening line in its history).
 */

export interface OpeningContext {
  mode: 'roleplay' | 'test' | 'free';
  track: TrackId;
  level: 1 | 2 | 3 | 4;
  scenarioId: string;
  title: string;
  scene: SceneId;
  role: string;
  goal: string;
  keyPhrases: KeyPhrase[];
  topic?: string;
  voiceId: VoiceId;
  nickname: string;
}

interface VoiceTone {
  /** English greeting word placed before the student's name. */
  hi: string;
  /** Korean greeting word placed before the student's name. */
  koHi: string;
  /** Short encouraging Korean signature appended to free-talk tips. */
  cheerKo: string;
}

/** Personality of each teacher / coach voice: Ms. Clara, Coach Liam, Ms. Maya, Coach Marcus. */
const VOICE_TONES: Record<VoiceId, VoiceTone> = {
  Kore: { hi: 'Hi', koHi: '안녕', cheerKo: '천천히 해도 괜찮아요.' },
  Puck: { hi: 'Hey', koHi: '안녕', cheerKo: '가자, 챔피언!' },
  Zephyr: { hi: 'Hi', koHi: '안녕', cheerKo: '네 이야기가 정말 궁금해!' },
  Fenrir: { hi: 'Hello', koHi: '안녕', cheerKo: '천천히 해도 돼.' },
};

interface OpeningSeed {
  /** Supports {hi} and {name}. */
  reply: string;
  /** Supports {koHi} and {name}. */
  ko: string;
  tip: string;
  suggestions: [string, string, string];
  suggestionsKo: [string, string, string];
}

function fillTemplate(template: string, name: string, tone: VoiceTone): string {
  return template
    .replace(/\{hi\}/g, tone.hi)
    .replace(/\{koHi\}/g, tone.koHi)
    .replace(/\{name\}/g, name);
}

function fromSeed(seed: OpeningSeed, name: string, tone: VoiceTone): TeacherReply {
  const suggestions: SuggestionOption[] = seed.suggestions.map((en, idx) => ({
    en: fillTemplate(en, name, tone),
    ko: fillTemplate(seed.suggestionsKo[idx] || '', name, tone),
  }));
  return {
    reply: fillTemplate(seed.reply, name, tone),
    koreanMeaning: fillTemplate(seed.ko, name, tone),
    tip: seed.tip,
    readyToFinish: false,
    suggestions,
  };
}

/* -------------------------------------------------------------------------- */
/* Roleplay scenes (24 curriculum scenarios, matched by scenarioId)            */
/* -------------------------------------------------------------------------- */

const SCENARIO_OPENINGS: Record<string, OpeningSeed> = {
  /* ================= DAILY LIFE ================= */
  'daily-1-hello': {
    reply: `{hi}, {name}! I'm Mia, your new classmate. Welcome to our class! What's your name?`,
    ko: `{koHi}, {name}! 나는 네 새 반 친구 미아야. 우리 반에 온 걸 환영해! 이름이 뭐야?`,
    tip: '이름을 말할 때는 "My name is ________."라고 하면 돼요!',
    suggestions: ['Hi! My name is {name}.', 'Hi! Nice to meet you.', "I'm from Korea."],
    suggestionsKo: ['안녕! 내 이름은 {name}이야.', '안녕! 만나서 반가워.', '나는 한국에서 왔어.'],
  },
  'daily-1-likes': {
    reply: `{hi}, {name}! I'm so happy to see you today. What food do you like?`,
    ko: `{koHi}, {name}! 오늘 만나서 정말 반가워. 어떤 음식을 좋아해?`,
    tip: '"I like ________."라고 말하면 돼요!',
    suggestions: ['My favorite food is pizza.', 'I like soccer.', 'Do you like music?'],
    suggestionsKo: ['내가 제일 좋아하는 음식은 피자야.', '나는 축구를 좋아해.', '너는 음악 좋아해?'],
  },
  'daily-1-break': {
    reply: `{hi}, {name}! If you need anything in class, just ask me. Do you need a pencil?`,
    ko: `{koHi}, {name}! 수업 중에 필요한 게 있으면 선생님에게 물어보렴. 연필이 필요하니?`,
    tip: '부탁할 때는 "May I ...?"로 시작하면 공손해요!',
    suggestions: ['Can I borrow a pencil?', 'May I go to the restroom?', 'Thank you so much.'],
    suggestionsKo: ['연필 하나 빌려도 될까?', '화장실 다녀와도 될까요?', '정말 고마워.'],
  },
  'daily-2-cafe': {
    reply: `{hi}, {name}! Welcome to our bakery café! What can I get for you today?`,
    ko: `{koHi}, {name}! 우리 베이커리 카페에 온 걸 환영해! 오늘 뭐 드려요?`,
    tip: '주문할 때는 "Can I have ________, please?"라고 말해 보세요!',
    suggestions: ['Can I have a croissant, please?', 'One orange juice, please.', 'How much is it?'],
    suggestionsKo: ['크루아상 하나 주시겠어요?', '오렌지 주스 하나 주세요.', '얼마인가요?'],
  },
  'daily-2-mart': {
    reply: `{hi}, {name}! Are you looking for something? I can help you find it.`,
    ko: `{koHi}, {name}! 뭐 찾는 게 있니? 내가 찾는 걸 도와줄게.`,
    tip: '"Excuse me, where is ________?"라고 물어보면 돼요!',
    suggestions: ['Excuse me, where is the water?', 'Do you have bananas?', 'I need a bag, please.'],
    suggestionsKo: ['실례지만 물이 어디 있나요?', '바나나 있나요?', '봉투 하나 주세요.'],
  },
  'daily-2-restaurant': {
    reply: `{hi}, {name}! Welcome! Here is your menu. Can I get you something to drink?`,
    ko: `{koHi}, {name}! 어서 오세요! 여기 메뉴판이에요. 마실 것 좀 드릴까요?`,
    tip: '물이나 음식을 더 부탁할 때는 "Can I have some water, please?"라고 말해요!',
    suggestions: ['Can I have some water, please?', 'No onions, please.', 'It is delicious!'],
    suggestionsKo: ['물 좀 주실 수 있나요?', '양파는 빼 주세요.', '정말 맛있어요!'],
  },
  'daily-3-airport': {
    reply: `{hi}, {name}! Welcome to the airport. May I ask why you are visiting?`,
    ko: `{koHi}, {name}! 공항에 오신 걸 환영해요. 어떤 이유로 방문하셨나요?`,
    tip: '방문 목적은 "I\'m here for ________."라고 말하면 돼요!',
    suggestions: ["I'm here for soccer training.", 'I will stay for two weeks.', 'Where can I get my bag?'],
    suggestionsKo: ['축구 훈련을 받으러 왔어요.', '2주 동안 머물 거예요.', '짐은 어디서 찾나요?'],
  },
  'daily-3-directions': {
    reply: `{hi}, {name}! You look a little lost. Are you looking for somewhere?`,
    ko: `{koHi}, {name}! 길을 조금 잃어버린 것처럼 보여요. 어디를 찾고 있나요?`,
    tip: '"How do I get to ________?"라고 물으면 길을 알려 줄 거예요!',
    suggestions: ['How do I get to the stadium?', 'Is it far from here?', 'Could you speak a little slower?'],
    suggestionsKo: ['경기장에 어떻게 가나요?', '여기서 먼가요?', '조금만 천천히 말해 주실래요?'],
  },
  'daily-3-train': {
    reply: `{hi}, {name}! Welcome to the ticket counter. Where would you like to go today?`,
    ko: `{koHi}, {name}! 매표소에 오신 걸 환영해요. 오늘 어디로 가고 싶으세요?`,
    tip: '"One ticket to ________, please."라고 말하면 표를 살 수 있어요!',
    suggestions: ['One round-trip ticket, please.', 'What time is the next train?', 'Which platform should I go to?'],
    suggestionsKo: ['왕복 표 한 장 주세요.', '다음 기차는 몇 시에 있나요?', '몇 번 승강장으로 가야 하나요?'],
  },
  'daily-4-weekend': {
    reply: `{hi}, {name}! Are you free this Sunday afternoon? I want to hang out together!`,
    ko: `{koHi}, {name}! 이번 일요일 오후에 시간 돼? 같이 놀고 싶어!`,
    tip: '약속을 잡을 때는 "Let\'s meet at ________."라고 말해 보세요!',
    suggestions: ['Sounds great, see you there!', 'How about watching a match together?', "Let's meet at two o'clock."],
    suggestionsKo: ['좋아, 거기서 보자!', '같이 경기 보는 거 어때?', '2시에 만나자.'],
  },
  'daily-4-health': {
    reply: `{hi}, {name}! You don't look well today. What's wrong?`,
    ko: `{koHi}, {name}! 오늘 좀 안 좋아 보이네. 어디가 아프니?`,
    tip: '아픈 곳은 "I have a ________." 또는 "My ________ hurts."라고 말해요!',
    suggestions: ['I have a headache.', 'My stomach hurts a little.', 'It started yesterday morning.'],
    suggestionsKo: ['머리가 아파요.', '배가 조금 아파요.', '어제 아침부터 아팠어요.'],
  },
  'daily-4-homestay': {
    reply: `{hi}, {name}! Welcome home! How was your day today?`,
    ko: `{koHi}, {name}! 집에 온 걸 환영해! 오늘 하루 어땠니?`,
    tip: '이유를 말할 때는 "because"를 붙여 보세요. 예: I\'m happy because we won!',
    suggestions: ['Today was awesome because we won!', 'Thanks for making dinner.', 'I will wash my hands first.'],
    suggestionsKo: ['우리가 이겨서 오늘 정말 좋았어요!', '저녁 만들어 주셔서 감사합니다.', '먼저 손 씻고 올게요.'],
  },

  /* ================= SOCCER ENGLISH ================= */
  'soccer-1-calls': {
    reply: `{hi}, {name}! Let's warm up with a rondo! Call for the ball when you're open!`,
    ko: `{koHi}, {name}! 론도로 몸 좀 풀자! 공 받을 준비되면 크게 외쳐!`,
    tip: '공을 달라고 할 때는 "Pass! Right here!"라고 크게 외치면 돼요!',
    suggestions: ['Pass! Right here!', 'Man on!', 'Nice pass! Good job!'],
    suggestionsKo: ['패스! 여기야!', '뒤에 수비 붙었어!', '패스 좋아! 잘했어!'],
  },
  'soccer-1-coach-hello': {
    reply: `{hi}, {name}! Welcome to today's training! What position do you play?`,
    ko: `{koHi}, {name}! 오늘 훈련에 온 걸 환영한다! 어떤 포지션을 뛰니?`,
    tip: '포지션은 "I play ________."라고 말해요. 예: I play midfielder.',
    suggestions: ['I play midfielder.', 'Good afternoon, Coach!', "I'm ready!"],
    suggestionsKo: ['저는 미드필더예요.', '안녕하세요, 코치님!', '준비됐어요!'],
  },
  'soccer-1-locker': {
    reply: `{hi}, {name}! Nice cleats! Are you ready for training?`,
    ko: `{koHi}, {name}! 축구화 멋지다! 훈련 준비됐어?`,
    tip: '"Nice ________!"라고 하면 친구의 물건을 칭찬할 수 있어요!',
    suggestions: ['Nice boots!', "Let's go out!", 'Where are my shin guards?'],
    suggestionsKo: ['축구화 멋지다!', '밖으로 나가자!', '내 정강이 보호대 어디 있지?'],
  },
  'soccer-2-dorm': {
    reply: `{hi}, {name}! That was a long training, right? What time do we wake up tomorrow?`,
    ko: `{koHi}, {name}! 오늘 훈련 길었지? 내일 몇 시에 일어나야 해?`,
    tip: '궁금한 시간은 "What time is ________?"라고 물어보세요!',
    suggestions: ['What time is dinner?', 'Can I borrow your charger?', 'Do you want to play video games?'],
    suggestionsKo: ['저녁 몇 시예요?', '충전기 좀 빌려도 될까?', '게임 같이 할래?'],
  },
  'soccer-2-bonding': {
    reply: `{hi}, {name}! Great practice today! Who is your favorite soccer player?`,
    ko: `{koHi}, {name}! 오늘 연습 정말 좋았어! 좋아하는 축구 선수는 누구야?`,
    tip: '"My favorite player is ________."라고 대답해 보세요!',
    suggestions: [
      'My favorite player is Son Heung-min.',
      'I like him because he never gives up.',
      'Your shot was amazing today!',
    ],
    suggestionsKo: [
      '제일 좋아하는 선수는 손흥민이에요.',
      '그는 절대 포기하지 않아서 좋아해요.',
      '오늘 네 슛 진짜 대단했어!',
    ],
  },
  'soccer-2-dining': {
    reply: `{hi}, {name}! Dinner is ready! Would you like some pasta?`,
    ko: `{koHi}, {name}! 저녁 준비됐어! 파스타 좀 드릴까?`,
    tip: '더 달라고 할 때는 "Can I have more ________, please?"라고 말해요!',
    suggestions: ['Can I have some more pasta, please?', 'Where do I put my dirty jersey?', 'Thank you for the meal!'],
    suggestionsKo: ['파스타 좀 더 주시겠어요?', '빨래할 유니폼은 어디에 두나요?', '잘 먹었습니다!'],
  },
  'soccer-3-tactics': {
    reply: `{hi}, {name}! Listen up! When they pass to the left, we press together. Got it?`,
    ko: `{koHi}, {name}! 잘 들어! 상대가 왼쪽으로 패스하면 우리 같이 압박 들어간다. 알겠지?`,
    tip: '"Cover me!" / "Switch the play!" 같은 전술 콜을 바로 외쳐 보세요!',
    suggestions: ['Switch the play!', "Cover me! I'm stepping!", 'Line up! Push up!'],
    suggestionsKo: ['반대쪽으로 크게 전환해!', '내 뒤 커버해 줘! 나 압박 간다!', '라인 올려! 전진해!'],
  },
  'soccer-3-halftime': {
    reply: `{hi}, {name}! Gather around the board. In the second half, I want you to press higher. Any questions?`,
    ko: `{koHi}, {name}! 보드 앞으로 모여. 후반전엔 더 높게 압박해 줘. 궁금한 것 있니?`,
    tip: '이해했으면 "Got it!"이라고 말하고, 궁금한 건 "Should I ...?"로 물어보세요!',
    suggestions: ['Got it! I will scan more.', 'Should I mark number ten?', "Let's win the second half!"],
    suggestionsKo: ['알겠습니다! 주변 더 자주 살필게요.', '제가 10번 선수를 마크할까요?', '후반전 꼭 이깁시다!'],
  },
  'soccer-3-injury': {
    reply: `{hi}, {name}! You look hurt. Where does it hurt?`,
    ko: `{koHi}, {name}! 다친 것 같아 보이는구나. 어디가 아프니?`,
    tip: '"My ________ hurts when I ________."라고 말하면 정확해요!',
    suggestions: ['My ankle hurts when I sprint.', 'I have a cramp in my calf.', 'Can I get some ice?'],
    suggestionsKo: ['전력 질주할 때 발목이 아파요.', '종아리에 쥐가 났어요.', '얼음찜질 좀 할 수 있을까요?'],
  },
  'soccer-4-feedback': {
    reply: `{hi}, {name}! Great effort out there today. How do you think you played?`,
    ko: `{koHi}, {name}! 오늘 정말 수고 많았어. 스스로 생각하기에 오늘 경기 어땠니?`,
    tip: '"I think I ________ well, but I need to ________."처럼 말해 보세요!',
    suggestions: ['I think I pressed well today.', 'I rushed my pass under pressure.', 'What should I focus on next week?'],
    suggestionsKo: ['오늘 압박은 잘한 것 같아요.', '압박 속에서 패스를 서둘렀어요.', '다음 주엔 어떤 부분에 집중할까요?'],
  },
  'soccer-4-referee': {
    reply: `{hi}, {name}! That was a tough tackle. Are you okay, and what happened from your side?`,
    ko: `{koHi}, {name}! 방금 태클이 거셌어. 괜찮니? 네가 본 상황은 어땠는지 말해 줄래?`,
    tip: '사과할 때는 "Sorry, Ref!" 또는 "My apologies."라고 정중하게 말하면 돼요!',
    suggestions: ['Sorry, are you okay?', 'My apologies, Ref. It was a mistake.', 'Excuse me, was it a foul or corner?'],
    suggestionsKo: ['미안해, 괜찮아?', '죄송합니다 심판님, 실수였습니다.', '실례지만 파울인가요 코너킥인가요?'],
  },
  'soccer-4-interview': {
    reply: `{hi}, {name}! What a game! The final whistle just blew. How do you feel right now?`,
    ko: `{koHi}, {name}! 정말 대단한 경기였어요! 방금 경기가 끝났는데 지금 기분이 어때요?`,
    tip: '기분과 이유를 함께 말해 보세요. 예: I\'m happy because my team played together!',
    suggestions: [
      "I'm really happy because our team played together!",
      'Scoring that goal felt incredible.',
      'My dream is to play in Europe.',
    ],
    suggestionsKo: [
      '우리 팀이 함께 뛰어서 정말 기뻐요!',
      '그 골을 넣었을 때 정말 짜릿했어요.',
      '제 꿈은 유럽에서 뛰는 거예요.',
    ],
  },
};

/* -------------------------------------------------------------------------- */
/* Level-up test greetings (8: track × level) — greeting only, rules intact   */
/* -------------------------------------------------------------------------- */

const TEST_OPENINGS: Record<string, OpeningSeed> = {
  'daily-1': {
    reply: `{hi}, {name}! Welcome to our school! I'm Mia, your new classmate. What's your name?`,
    ko: `{koHi}, {name}! 우리 학교에 온 걸 환영해! 나는 네 새 반 친구 미아야. 이름이 뭐야?`,
    tip: '"Hello, nice to meet you!"라고 먼저 인사해 보세요!',
    suggestions: ['Hello, nice to meet you!', "I'm from Korea.", 'I like soccer.'],
    suggestionsKo: ['안녕, 만나서 반가워!', '나는 한국에서 왔어.', '나는 축구를 좋아해.'],
  },
  'daily-2': {
    reply: `{hi}, {name}! Welcome to our bakery café! What can I get for you today?`,
    ko: `{koHi}, {name}! 베이커리 카페에 오신 걸 환영해요! 오늘 무엇을 드릴까요?`,
    tip: '음료와 간식을 "Can I have ________, please?"로 주문해 보세요!',
    suggestions: ['Can I have a sandwich, please?', 'How much is it?', 'For here, please.'],
    suggestionsKo: ['샌드위치 하나 주세요.', '얼마예요?', '먹고 갈게요.'],
  },
  'daily-3': {
    reply: `{hi}, {name}! You look new here. Do you need help finding something?`,
    ko: `{koHi}, {name}! 여기 처음 오신 것 같아요. 찾는 곳을 도와드릴까요?`,
    tip: '"Excuse me, where is ________?" 또는 "What time is ________?"로 물어보세요!',
    suggestions: ['Excuse me, where is the bus stop?', 'What time is the next train?', 'Turn left at the corner.'],
    suggestionsKo: ['실례지만 버스 정류장이 어디예요?', '다음 기차는 몇 시예요?', '모퉁이에서 왼쪽으로 도세요.'],
  },
  'daily-4': {
    reply: `{hi}, {name}! Welcome home! How was your day, and how are you feeling?`,
    ko: `{koHi}, {name}! 집에 온 걸 환영해! 오늘 하루 어땠고, 기분은 좀 어때?`,
    tip: '오늘 있었던 일을 "because"로 이유와 함께 말해 보세요!',
    suggestions: ['Today was tiring because we trained hard.', 'My leg feels a little sore.', 'Can we go to the park this Saturday?'],
    suggestionsKo: ['훈련을 힘들게 해서 오늘은 좀 피곤했어요.', '다리가 조금 아파요.', '이번 토요일에 공원에 가도 될까요?'],
  },
  'soccer-1': {
    reply: `{hi}, {name}! Welcome to your first training! What position do you play?`,
    ko: `{koHi}, {name}! 첫 훈련에 온 걸 환영한다! 어떤 포지션에서 뛰니?`,
    tip: '"Hi, Coach!"라고 인사하고, "I play ________."로 포지션을 말해 보세요!',
    suggestions: ['Hi, Coach!', 'Pass me the ball!', 'Can I drink water?'],
    suggestionsKo: ['안녕하세요, 코치님!', '공 이리 주세요!', '물 마셔도 될까요?'],
  },
  'soccer-2': {
    reply: `{hi}, {name}! That was a long evening training. What time is breakfast tomorrow?`,
    ko: `{koHi}, {name}! 오늘 저녁 훈련 길었지? 내일 아침 몇 시에 먹어?`,
    tip: '"What time is ________?" 또는 "Can I borrow ________?"로 물어보세요!',
    suggestions: ['What time is breakfast?', 'Can I borrow your charger?', 'Good game today!'],
    suggestionsKo: ['아침 몇 시예요?', '충전기 좀 빌려도 될까?', '오늘 경기 좋았어!'],
  },
  'soccer-3': {
    reply: `{hi}, {name}! Listen carefully. In the second half, I want you to press higher. Got it?`,
    ko: `{koHi}, {name}! 잘 들어. 후반전에 우리는 더 높게 압박한다. 알겠지?`,
    tip: '이해했으면 "Got it!"이라고 대답하고, 궁금한 건 "Should I ...?"로 물어보세요!',
    suggestions: ['Got it, I will press higher.', 'Should I stay wide or drop back?', 'Watch my back!'],
    suggestionsKo: ['알겠어요, 더 높게 압박할게요.', '넓게 서야 해요, 아니면 내려와야 해요?', '내 뒤 조심해!'],
  },
  'soccer-4': {
    reply: `{hi}, {name}! Great game today. Let's talk about your match. What do you think went well?`,
    ko: `{koHi}, {name}! 오늘 경기 정말 수고했어. 경기 이야기를 해 보자. 뭐가 잘 됐다고 생각하니?`,
    tip: '잘한 점과 아쉬운 점을 "I think I ________, but ________."로 말해 보세요!',
    suggestions: ['I think I pressed well, but I rushed my pass.', 'I want to improve my first touch.', 'Thank you for coaching us today.'],
    suggestionsKo: [
      '압박은 잘했는데 패스를 서둘렀어요.',
      '첫 터치를 더 좋게 만들고 싶어요.',
      '오늘 지도해 주셔서 감사합니다.',
    ],
  },
};

/* -------------------------------------------------------------------------- */
/* Free Talk: 6 preset topics × 4 levels                                      */
/* -------------------------------------------------------------------------- */

interface FreeTalkLevelLine {
  en: string;
  ko: string;
}

interface FreeTalkOpeningSeed {
  /** Short English topic phrase used in "Let's talk about ___." */
  topicEn: string;
  topicKo: string;
  questions: Record<1 | 2 | 3 | 4, FreeTalkLevelLine>;
  tip: string;
  suggestions: [string, string, string];
  suggestionsKo: [string, string, string];
}

const FREE_TALK_OPENINGS: Record<string, FreeTalkOpeningSeed> = {
  'school-day': {
    topicEn: 'school',
    topicKo: '오늘 학교 이야기',
    questions: {
      1: { en: 'Do you like school?', ko: '학교는 재미있어?' },
      2: { en: 'What did you do at school today?', ko: '오늘 학교에서 뭐 했어?' },
      3: { en: 'What was the most fun part of your school day today?', ko: '오늘 학교에서 제일 재미있었던 건 뭐였어?' },
      4: { en: 'How was your school day today? What was the best part?', ko: '오늘 학교 어땠어? 제일 좋았던 건 뭐였어?' },
    },
    tip: '오늘 있었던 일을 한 문장으로 말해 보세요! 예: I played soccer at lunch.',
    suggestions: ['Today was a fun day at school.', 'My favorite subject is music.', 'I played soccer with my friends at lunch.'],
    suggestionsKo: ['오늘 학교에서 재미있는 하루였어.', '내가 제일 좋아하는 과목은 음악이야.', '점심시간에 친구들이랑 축구했어.'],
  },
  'favorite-player': {
    topicEn: 'soccer players',
    topicKo: '좋아하는 축구 선수',
    questions: {
      1: { en: 'Who is your favorite soccer player?', ko: '제일 좋아하는 축구 선수는 누구야?' },
      2: { en: 'Who is your favorite soccer player, and why do you like him?', ko: '제일 좋아하는 축구 선수는 누구이고, 왜 좋아해?' },
      3: { en: 'Who is your favorite soccer player, and what do you like about his play?', ko: '제일 좋아하는 축구 선수는 누구고, 그의 플레이 중 어떤 점이 좋아?' },
      4: { en: 'Who is your favorite soccer player, and why do they inspire you?', ko: '제일 좋아하는 축구 선수는 누구야? 왜 그 선수가 멋진 선수라고 생각해?' },
    },
    tip: '"My favorite player is ________."로 시작해 보세요!',
    suggestions: ['My favorite player is Son Heung-min.', 'I like his speed and shooting.', 'He never gives up.'],
    suggestionsKo: ['내가 제일 좋아하는 선수는 손흥민이야.', '나는 그의 스피드와 슈팅을 좋아해.', '그는 절대 포기하지 않아.'],
  },
  'match-story': {
    topicEn: 'matches',
    topicKo: '최근 경기 이야기',
    questions: {
      1: { en: 'Did you watch a soccer match yesterday?', ko: '어제 축구 경기 봤어?' },
      2: { en: 'What was the best moment in the match you watched?', ko: '본 경기 중에 제일 멋있었던 장면이 뭐였어?' },
      3: { en: 'Tell me about the last match you watched. Which goal was the most exciting?', ko: '마지막으로 본 경기 이야기해 줘. 어떤 골이 제일 멋있었어?' },
      4: { en: 'Did you watch a great match recently? Tell me all about the best moment!', ko: '최근에 멋진 경기 봤어? 제일 좋았던 순간을 이야기해 줘!' },
    },
    tip: '"I watched a great match."처럼 먼저 말하고, 어떤 골이 멋있었는지 이어 말해 보세요!',
    suggestions: ['I watched a great match yesterday.', 'The winning goal was amazing!', 'My team won two to one.'],
    suggestionsKo: ['어제 멋진 경기를 봤어.', '결승골이 정말 대단했어!', '우리 팀이 2 대 1로 이겼어.'],
  },
  'europe-travel': {
    topicEn: 'travel in Europe',
    topicKo: '유럽 여행',
    questions: {
      1: { en: 'Do you want to go to Europe?', ko: '유럽에 가 보고 싶어?' },
      2: { en: 'Which country in Europe do you want to visit?', ko: '유럽에서 어느 나라에 가 보고 싶어?' },
      3: { en: 'Which country in Europe do you want to visit, and what do you want to do there?', ko: '유럽에서 어느 나라에 가고 싶고, 거기서 뭘 하고 싶어?' },
      4: { en: 'Have you ever dreamed of traveling in Europe? Where would you go first?', ko: '유럽 여행을 꿈꿔 본 적 있어? 제일 먼저 어디에 가고 싶어?' },
    },
    tip: '"I want to travel to ________."라고 가 보고 싶은 나라를 말해 보세요!',
    suggestions: ['I want to travel to Spain.', 'I want to watch a real soccer match.', 'The food there looks delicious.'],
    suggestionsKo: ['나는 스페인에 가 보고 싶어.', '진짜 축구 경기를 보고 싶어.', '거기 음식은 정말 맛있어 보여.'],
  },
  'food-snacks': {
    topicEn: 'food and snacks',
    topicKo: '좋아하는 음식과 간식',
    questions: {
      1: { en: 'What food do you like?', ko: '어떤 음식을 좋아해?' },
      2: { en: 'What is your favorite food and snack?', ko: '제일 좋아하는 음식과 간식은 뭐야?' },
      3: { en: 'What is your favorite food, and why do you like it so much?', ko: '제일 좋아하는 음식은 뭐고, 왜 그렇게 좋아해?' },
      4: { en: "What's your favorite food or snack these days? Tell me what makes it so delicious!", ko: '요즘 제일 좋아하는 음식이나 간식은 뭐야? 왜 그렇게 맛있는지 알려 줘!' },
    },
    tip: '"My favorite food is ________."라고 좋아하는 음식을 말해 보세요!',
    suggestions: ['My favorite food is pizza.', 'I love ice cream in summer.', 'Can you eat spicy food?'],
    suggestionsKo: ['내가 제일 좋아하는 음식은 피자야.', '여름엔 아이스크림이 제일 좋아.', '매운 음식 먹을 수 있어?'],
  },
  'my-dream': {
    topicEn: 'your dream',
    topicKo: '나의 꿈',
    questions: {
      1: { en: 'What is your dream?', ko: '너의 꿈은 뭐야?' },
      2: { en: 'What is your big dream for the future?', ko: '앞으로의 큰 꿈은 뭐야?' },
      3: { en: 'What is your biggest dream, and how are you practicing for it?', ko: '가장 큰 꿈은 뭐고, 그 꿈을 위해 어떻게 연습하고 있어?' },
      4: { en: 'What is your big dream for the future, and what are you doing to reach it?', ko: '앞으로의 큰 꿈은 뭐고, 그 꿈을 이루기 위해 뭐 하고 있어?' },
    },
    tip: '"My dream is to ________."라고 꿈을 말해 보세요!',
    suggestions: ['My dream is to play in Europe.', 'I practice every day after school.', 'I want to be a great striker.'],
    suggestionsKo: ['내 꿈은 유럽에서 뛰는 거야.', '나는 방과 후에 매일 연습해.', '나는 훌륭한 공격수가 되고 싶어.'],
  },
};

function freeTalkLeadIn(level: 1 | 2 | 3 | 4, seed: FreeTalkOpeningSeed, name: string, tone: VoiceTone) {
  const q = seed.questions[level] || seed.questions[1];
  switch (level) {
    case 1:
      return {
        reply: `${tone.hi}, ${name}! Let's talk about ${seed.topicEn}. ${q.en}`,
        ko: `${tone.koHi}, ${name}! ${seed.topicKo} 이야기를 해 보자. ${q.ko}`,
      };
    case 2:
      return {
        reply: `${tone.hi}, ${name}! Today's topic is ${seed.topicEn}. ${q.en}`,
        ko: `${tone.koHi}, ${name}! 오늘의 주제는 ${seed.topicKo}야. ${q.ko}`,
      };
    case 3:
      return {
        reply: `${tone.hi}, ${name}! I'm happy to talk about ${seed.topicEn} with you today. ${q.en}`,
        ko: `${tone.koHi}, ${name}! 오늘 ${seed.topicKo}에 대해 너랑 이야기하게 되어 기뻐. ${q.ko}`,
      };
    default:
      return {
        reply: `${tone.hi}, ${name}! It's a great day for a chat about ${seed.topicEn}. ${q.en}`,
        ko: `${tone.koHi}, ${name}! 오늘은 ${seed.topicKo}에 대해 재미있게 이야기해 보자. ${q.ko}`,
      };
  }
}

function buildFreeTalkOpening(
  seed: FreeTalkOpeningSeed,
  level: 1 | 2 | 3 | 4,
  name: string,
  tone: VoiceTone
): TeacherReply {
  const lead = freeTalkLeadIn(level, seed, name, tone);
  return {
    reply: lead.reply,
    koreanMeaning: lead.ko,
    tip: `${seed.tip} ${tone.cheerKo}`,
    readyToFinish: false,
    suggestions: seed.suggestions.map((en, idx) => ({ en, ko: seed.suggestionsKo[idx] })),
  };
}

/* -------------------------------------------------------------------------- */
/* Free Talk: user-typed custom topic (Korean or English) × 4 levels          */
/* -------------------------------------------------------------------------- */

const CUSTOM_TOPIC_OPENERS: Record<
  1 | 2 | 3 | 4,
  {
    reply: (topic: string) => string;
    ko: (topic: string) => string;
    tip: string;
    suggestions: [string, string, string];
    suggestionsKo: [string, string, string];
  }
> = {
  1: {
    reply: (topic) => `Let's talk about ${topic} today. Tell me about it!`,
    ko: (topic) => `오늘은 '${topic}'에 대해 이야기해 보자. 어떤 이야기든 좋아!`,
    tip: '주제에 대해 생각나는 말을 한 문장으로 해 보세요! 한국어로 먼저 말해도 괜찮아요.',
    suggestions: ['I like it!', 'It is fun!', 'I want to tell you.'],
    suggestionsKo: ['나는 그게 좋아!', '정말 재미있어!', '너에게 말하고 싶어.'],
  },
  2: {
    reply: (topic) => `Let's talk about ${topic} today. What do you want to say about it?`,
    ko: (topic) => `오늘은 '${topic}'에 대해 이야기해 보자. 무슨 이야기를 하고 싶어?`,
    tip: '주제에 대해 좋아하는 점이나 궁금한 점을 하나씩 말해 보세요!',
    suggestions: ['I want to talk about it.', 'It is very interesting.', 'What do you think?'],
    suggestionsKo: ['그 이야기를 하고 싶어.', '정말 흥미로워.', '너는 어떻게 생각해?'],
  },
  3: {
    reply: (topic) => `Today we're going to talk about ${topic}. What made you think of this topic?`,
    ko: (topic) => `오늘은 '${topic}'에 대해 이야기해 볼 거야. 왜 이 주제가 떠올랐어?`,
    tip: '주제를 고른 이유와 좋아하는 점을 "because"로 이어 말해 보세요!',
    suggestions: ["I'm interested in this topic because it's fun.", 'Can I tell you about it?', 'What do you think about it?'],
    suggestionsKo: ['이 주제에 관심 있어. 정말 재미있거든.', '그 이야기를 해도 될까?', '그것에 대해 어떻게 생각해?'],
  },
  4: {
    reply: (topic) => `Let's have a fun chat about ${topic} today. Tell me anything you like about it!`,
    ko: (topic) => `오늘은 '${topic}'에 대해 재미있게 이야기해 보자. 어떤 생각이든 편하게 말해 줘!`,
    tip: '주제에 대한 내 생각과 이유를 두 문장으로 이어 말해 보세요!',
    suggestions: ["I'd love to tell you about it.", "That's why I like it so much.", "What's your opinion on this topic?"],
    suggestionsKo: ['그 이야기를 꼭 해 주고 싶어.', '그래서 내가 그걸 정말 좋아해.', '이 주제에 대해 어떻게 생각해?'],
  },
};

function buildCustomTopicOpening(
  topicRaw: string,
  level: 1 | 2 | 3 | 4,
  name: string,
  tone: VoiceTone
): TeacherReply {
  const topic = (topicRaw || '').trim().replace(/\s+/g, ' ').slice(0, 80) || 'your favorite thing';
  const tpl = CUSTOM_TOPIC_OPENERS[level] || CUSTOM_TOPIC_OPENERS[1];
  return {
    reply: `${tone.hi}, ${name}! ${tpl.reply(topic)}`,
    koreanMeaning: `${tone.koHi}, ${name}! ${tpl.ko(topic)}`,
    tip: `${tpl.tip} ${tone.cheerKo}`,
    readyToFinish: false,
    suggestions: tpl.suggestions.map((en, idx) => ({ en, ko: tpl.suggestionsKo[idx] })),
  };
}

function findFreeTalkSeed(ctx: OpeningContext): FreeTalkOpeningSeed | null {
  const id = ctx.scenarioId || '';
  if (id.startsWith('free-custom')) return null;
  for (const topic of FREE_TALK_TOPICS) {
    if (id === `free-${topic.id}` || id.startsWith(`free-${topic.id}-`)) {
      const seed = FREE_TALK_OPENINGS[topic.id];
      if (seed) return seed;
    }
  }
  for (const topic of FREE_TALK_TOPICS) {
    if (topic.title === ctx.title || (ctx.topic && topic.topicHint === ctx.topic)) {
      const seed = FREE_TALK_OPENINGS[topic.id];
      if (seed) return seed;
    }
  }
  return null;
}

function genericOpening(name: string, tone: VoiceTone): TeacherReply {
  return {
    reply: `${tone.hi}, ${name}! I'm so happy to practice with you today. Let's start! What would you like to say first?`,
    koreanMeaning: `${tone.koHi}, ${name}! 오늘 같이 연습하게 되어 정말 기뻐. 시작해 보자! 먼저 어떤 말을 하고 싶어?`,
    tip: `편하게 한 문장부터 말해 보세요! ${tone.cheerKo}`,
    readyToFinish: false,
    suggestions: [
      { en: "Hi! I'm ready!", ko: '안녕! 준비됐어요!' },
      { en: 'Nice to meet you.', ko: '만나서 반가워요.' },
      { en: "Let's start!", ko: '시작해요!' },
    ],
  };
}

/**
 * Builds the teacher's opening line instantly on the client (no network).
 * The result has the same shape as a server `TeacherReply`.
 */
export function buildInstantOpening(ctx: OpeningContext): TeacherReply {
  const name = (ctx.nickname || '').trim().slice(0, 20) || 'Donghyun';
  const tone = VOICE_TONES[ctx.voiceId] || VOICE_TONES.Kore;
  const level = (Math.min(4, Math.max(1, Number(ctx.level) || 1)) as 1 | 2 | 3 | 4);

  if (ctx.mode === 'free') {
    const seed = findFreeTalkSeed(ctx);
    if (seed) return buildFreeTalkOpening(seed, level, name, tone);

    const customTopic =
      (ctx.topic && ctx.topic.trim()) ||
      (ctx.title || '').replace(/^자유 주제:\s*/, '').trim();
    return buildCustomTopicOpening(customTopic, level, name, tone);
  }

  if (ctx.mode === 'test') {
    const seed = TEST_OPENINGS[`${ctx.track}-${level}`];
    if (seed) return fromSeed(seed, name, tone);
    return genericOpening(name, tone);
  }

  const seed = SCENARIO_OPENINGS[ctx.scenarioId];
  if (seed) return fromSeed(seed, name, tone);
  return genericOpening(name, tone);
}

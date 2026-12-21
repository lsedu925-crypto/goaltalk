import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  Lock,
  MessagesSquare,
  Play,
  Volume2,
} from 'lucide-react';
import {
  TRACK_INFO,
  getLevelsByTrack,
  getScenariosByTrackAndLevel,
} from '../data/curriculum';
import { SCENE_CATALOG, getVoiceById } from '../data/voices';
import { prefetchTeacherVoice, speakWithTeacherVoice } from '../lib/audio';
import type { Scenario, TrackId, VoiceId } from '../types';
import type { ActiveSessionConfig } from './ConversationStage';
import { FreeTalkSetup } from './FreeTalkSetup';

interface TrackViewProps {
  track: TrackId;
  unlockedLevel: number;
  unlockedLevels: { daily: number; soccer: number };
  selectedVoice: VoiceId;
  completedScenarios: string[];
  onBackHome: () => void;
  onStartSession: (session: ActiveSessionConfig) => void;
  onSelectVoice?: (voiceId: VoiceId) => void;
  onUnlockPreviewLevel?: (level: number) => void;
}

export function TrackView({
  track,
  unlockedLevel,
  unlockedLevels,
  selectedVoice,
  completedScenarios,
  onBackHome,
  onStartSession,
  onSelectVoice,
}: TrackViewProps) {
  const trackMeta = TRACK_INFO[track];
  const levels = getLevelsByTrack(track);
  const voiceInfo = getVoiceById(selectedVoice);

  const [activeLevel, setActiveLevel] = useState<number>(Math.min(4, Math.max(1, unlockedLevel)));
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [playingPhrase, setPlayingPhrase] = useState<string | null>(null);
  const [previewScenario, setPreviewScenario] = useState<Scenario | null>(null);
  const [freeTalkOpen, setFreeTalkOpen] = useState(false);

  const currentLevelInfo = levels.find((l) => l.level === activeLevel) || levels[0];
  const scenarios = getScenariosByTrackAndLevel(track, currentLevelInfo.level);
  const isLocked = currentLevelInfo.level > unlockedLevel;
  const accentBtn =
    track === 'soccer'
      ? 'bg-[#15803d] hover:bg-[#166534] text-white'
      : 'bg-[#1d4ed8] hover:bg-[#1e40af] text-white';

  const handlePlaySample = async (en: string) => {
    try {
      setPlayingPhrase(en);
      await speakWithTeacherVoice(en, selectedVoice);
    } catch {
      // Quietly ignore preview error in list view
    } finally {
      setPlayingPhrase((prev) => (prev === en ? null : prev));
    }
  };

  const launchScenario = (scenario: Scenario) => {
    onStartSession({
      mode: 'roleplay',
      track,
      level: scenario.level,
      scenarioId: scenario.id,
      title: scenario.title,
      subtitle: scenario.subtitle,
      scene: scenario.scene,
      role: scenario.role,
      goal: scenario.goal,
      keyPhrases: scenario.keyPhrases,
    });
  };

  const launchLevelTest = () => {
    const test = currentLevelInfo.testScenario;
    onStartSession({
      mode: 'test',
      track,
      level: currentLevelInfo.level,
      scenarioId: `${track}-test-lv${currentLevelInfo.level}`,
      title: test.title,
      subtitle: currentLevelInfo.summary,
      scene: test.scene,
      role: test.role,
      goal: test.goal,
      keyPhrases: test.keyPhrases.map((en) => ({
        en,
        ko: '테스트 추천 표현',
        pron: '필요할 때 눌러서 들어보세요',
      })),
    });
  };

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
      {/* Track Hero Banner */}
      <div
        className="relative rounded-2xl overflow-hidden min-h-[210px] sm:min-h-[240px] flex flex-col justify-end p-6 sm:p-9"
        style={{
          background:
            track === 'soccer'
              ? 'linear-gradient(135deg, #14532d 0%, #15803d 100%)'
              : 'linear-gradient(135deg, #1e3a8a 0%, #1d4ed8 100%)',
        }}
      >
        {!heroImgFailed && (
          <img
            src={trackMeta.heroImage}
            alt={trackMeta.title}
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
        )}
        <div
          className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/45 to-black/25"
          aria-hidden="true"
        />

        <div className="relative z-10 flex flex-col gap-3 max-w-2xl">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-white/90 hover:text-white w-fit cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            홈으로 돌아가기
          </button>
          <div>
            <p className="text-xs font-medium text-white/85 mb-1">
              {trackMeta.englishTitle} · 현재 열린 단계 Lv.{unlockedLevel} / 4 · 함께하는 선생님:{' '}
              {voiceInfo.koreanTitle}
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight">
              {trackMeta.title}
            </h1>
            <p className="text-sm sm:text-base text-white/90 mt-2 leading-relaxed">
              {trackMeta.description}
            </p>
          </div>
        </div>
      </div>

      {/* Free Talk Banner */}
      <section className="bg-white border border-[#dfe5e1] rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div
            className={`inline-flex items-center justify-center w-10 h-10 rounded-xl shrink-0 ${
              track === 'soccer' ? 'bg-[#f0fdf4] text-[#15803d]' : 'bg-[#eff6ff] text-[#1d4ed8]'
            }`}
          >
            <MessagesSquare className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-[#55645b]">자유 프리토킹 · FREE TALK</p>
            <h2 className="font-display text-lg sm:text-xl font-bold text-[#132018]">
              정해진 장면 말고, 하고 싶은 이야기로 자유롭게
            </h2>
            <p className="text-sm text-[#4a5950] mt-1 leading-relaxed">
              좋아하는 축구 선수, 최근 경기, 여행, 오늘 학교 이야기… 주제를 고르거나 직접 적어서{' '}
              {voiceInfo.koreanTitle}과 끝없이 대화해요.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setFreeTalkOpen(true)}
          className={`inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${accentBtn}`}
        >
          자유 프리토킹 시작
          <ArrowRight className="w-4 h-4" />
        </button>
      </section>

      {/* Level Selector Tabs */}
      <section className="space-y-3">
        <h2 className="font-display text-lg font-bold text-[#132018]">
          단계별 학습 코스
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {levels.map((lvl) => {
            const locked = lvl.level > unlockedLevel;
            const selected = activeLevel === lvl.level;
            const levelScenarios = getScenariosByTrackAndLevel(track, lvl.level);
            const doneCount = levelScenarios.filter((s) =>
              completedScenarios.includes(s.id)
            ).length;

            return (
              <button
                key={lvl.level}
                type="button"
                onClick={() => {
                  setActiveLevel(lvl.level);
                  setPreviewScenario(null);
                }}
                className={`text-left p-4 rounded-xl transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${
                  track === 'soccer'
                    ? 'focus-visible:ring-[#15803d]'
                    : 'focus-visible:ring-[#1d4ed8]'
                } ${
                  selected
                    ? track === 'soccer'
                      ? 'bg-white ring-2 ring-[#15803d] shadow-sm'
                      : 'bg-white ring-2 ring-[#1d4ed8] shadow-sm'
                    : 'bg-white border border-[#dfe5e1] hover:border-[#b7c4bc]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-xs font-semibold text-[#55645b] tabular-nums">
                    Lv.{lvl.level}
                  </span>
                  {locked ? (
                    <span className="inline-flex items-center gap-1 text-xs text-[#69786f]">
                      <Lock className="w-3.5 h-3.5" />
                      잠김
                    </span>
                  ) : (
                    <span className="text-xs font-medium text-[#15803d] tabular-nums">
                      {doneCount}/{levelScenarios.length} 완료
                    </span>
                  )}
                </div>
                <p className="font-display text-base font-bold text-[#132018] leading-snug">
                  {lvl.title}
                </p>
                <p className="text-xs text-[#55645b] mt-1">{lvl.schoolEquivalent}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Active Level Scenarios */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-[#dfe5e1] pb-4">
          <div>
            <p className="text-xs font-medium text-[#55645b] mb-1">
              Lv.{currentLevelInfo.level} · {currentLevelInfo.schoolEquivalent}
            </p>
            <h2 className="font-display text-2xl font-bold text-[#132018]">
              {currentLevelInfo.title}
            </h2>
            <p className="text-sm text-[#4f5e55] mt-1">{currentLevelInfo.summary}</p>
          </div>
          {isLocked && (
            <p className="text-sm font-medium text-[#b45309]">
              이전 단계의 레벨업 테스트를 통과하면 열려요
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch">
          {scenarios.map((scenario) => {
            const sceneMeta = SCENE_CATALOG[scenario.scene];
            const completed = completedScenarios.includes(scenario.id);
            return (
              <article
                key={scenario.id}
                className={`flex flex-col bg-white border border-[#dfe5e1] rounded-2xl overflow-hidden transition-shadow ${
                  isLocked ? 'opacity-70' : 'hover:shadow-md'
                }`}
              >
                <div
                  className="relative h-40 w-full overflow-hidden"
                  style={{ background: sceneMeta.gradientFallback }}
                >
                  <img
                    src={sceneMeta.imageUrl}
                    alt={sceneMeta.label}
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover object-center"
                  />
                  <div
                    className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/15 to-transparent"
                    aria-hidden="true"
                  />
                  <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between text-white text-xs font-medium">
                    <span>{sceneMeta.label}</span>
                    {completed && (
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        완료
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex-1 flex flex-col justify-between p-5 gap-4">
                  <div>
                    <p className="text-xs text-[#55645b] mb-1 tabular-nums">
                      핵심 표현 {scenario.keyPhrases.length}개 · 롤플레잉
                    </p>
                    <h3 className="font-display text-lg font-bold text-[#132018]">
                      {scenario.title}
                    </h3>
                    <p className="text-sm text-[#4a5950] mt-1.5 leading-relaxed">
                      {scenario.subtitle}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 pt-3 border-t border-[#edf1ee]">
                    <button
                      type="button"
                      disabled={isLocked}
                      onClick={() => launchScenario(scenario)}
                      className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${accentBtn}`}
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      대화 시작
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewScenario(scenario)}
                      className="px-3 py-2.5 rounded-lg text-xs font-semibold text-[#132018] bg-[#f2f5f3] hover:bg-[#e4ebe6] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      표현 보기
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        {/* Inline Key Phrase Preview Drawer when clicking "표현 보기" */}
        {previewScenario && (
          <div className="bg-white border border-[#cfd8d2] rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-4 pb-3 border-b border-[#edf1ee]">
              <div>
                <p className="text-xs text-[#55645b]">
                  {SCENE_CATALOG[previewScenario.scene].label} · 핵심 표현 미리 익히기
                </p>
                <h3 className="font-display text-xl font-bold text-[#132018]">
                  {previewScenario.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewScenario(null)}
                className="text-sm font-medium text-[#55645b] hover:text-[#132018] cursor-pointer"
              >
                닫기
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {previewScenario.keyPhrases.map((phrase, idx) => (
                <div
                  key={idx}
                  className="flex items-start justify-between gap-3 p-4 rounded-xl bg-[#f7f8f6] border border-[#e3e9e5]"
                >
                  <div className="space-y-1">
                    <p className="text-base font-semibold text-[#132018]">{phrase.en}</p>
                    <p className="text-sm text-[#3c4b42]">{phrase.ko}</p>
                    <p className="text-xs text-[#607066]">발음: {phrase.pron}</p>
                  </div>
                  <button
                    type="button"
                    onPointerEnter={() => prefetchTeacherVoice(phrase.en, selectedVoice)}
                    onClick={() => handlePlaySample(phrase.en)}
                    className={`p-2 rounded-lg shrink-0 transition-colors cursor-pointer ${
                      playingPhrase === phrase.en
                        ? 'bg-[#15803d] text-white'
                        : 'bg-white border border-[#d6dfd9] text-[#132018] hover:bg-[#edf2ee]'
                    }`}
                    aria-label={`${phrase.en} 발음 듣기`}
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Level-Up Speaking Test Banner */}
        <div className="bg-white border border-[#dfe5e1] rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="space-y-1.5 max-w-2xl">
            <div className="flex items-center gap-2 text-[#b45309] text-sm font-semibold">
              <Award className="w-4 h-4" />
              <span>
                {currentLevelInfo.level < 4
                  ? `Lv.${currentLevelInfo.level + 1} 잠금 해제 테스트`
                  : '최종 단계 마무리 테스트'}
              </span>
            </div>
            <h3 className="font-display text-xl sm:text-2xl font-bold text-[#132018]">
              {currentLevelInfo.testScenario.title}
            </h3>
            <p className="text-sm text-[#4a5950] leading-relaxed">
              {voiceInfo.koreanTitle}과 3번 이상 영어로 대화하면, 노력한 점·늘어난 실력에 대한
              적극적인 칭찬과 함께 부족한 부분을 쉽게 정리한 리포트를 받을 수 있어요.
            </p>
          </div>

          <button
            type="button"
            disabled={isLocked}
            onClick={launchLevelTest}
            className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-[#132018] hover:bg-[#1f3326] disabled:opacity-45 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            레벨업 테스트 시작
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>

      {freeTalkOpen && (
        <FreeTalkSetup
          defaultTrack={track}
          unlockedLevels={unlockedLevels}
          selectedVoice={selectedVoice}
          onSelectVoice={onSelectVoice}
          onStart={(session) => {
            setFreeTalkOpen(false);
            onStartSession(session);
          }}
          onClose={() => setFreeTalkOpen(false)}
        />
      )}
    </main>
  );
}

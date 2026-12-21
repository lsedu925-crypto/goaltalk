import { useEffect, useState } from 'react';
import { ArrowRight, MessagesSquare, Sparkles, X } from 'lucide-react';
import { FREE_TALK_ROLE, FREE_TALK_TOPICS, getFreeTalkTopic } from '../data/freeTalk';
import type { TrackId, VoiceId } from '../types';
import type { ActiveSessionConfig } from './ConversationStage';
import { VoicePicker } from './VoicePicker';

interface FreeTalkSetupProps {
  defaultTrack: TrackId;
  unlockedLevels: { daily: number; soccer: number };
  selectedVoice: VoiceId;
  onSelectVoice?: (voiceId: VoiceId) => void;
  onStart: (session: ActiveSessionConfig) => void;
  onClose: () => void;
}

const LEVEL_CHOICES: { level: 1 | 2 | 3 | 4; label: string; hint: string }[] = [
  { level: 1, label: 'Lv.1', hint: '아주 짧은 문장' },
  { level: 2, label: 'Lv.2', hint: '쉬운 생활 문장' },
  { level: 3, label: 'Lv.3', hint: '이유와 질문' },
  { level: 4, label: 'Lv.4', hint: '자연스러운 대화' },
];

function clampLevel(n: number): 1 | 2 | 3 | 4 {
  return Math.min(4, Math.max(1, Math.round(n))) as 1 | 2 | 3 | 4;
}

export function FreeTalkSetup({
  defaultTrack,
  unlockedLevels,
  selectedVoice,
  onSelectVoice,
  onStart,
  onClose,
}: FreeTalkSetupProps) {
  const initialTopicId = defaultTrack === 'soccer' ? 'favorite-player' : 'school-day';
  const [selectedId, setSelectedId] = useState<string>(initialTopicId);
  const [customText, setCustomText] = useState('');
  const [level, setLevel] = useState<1 | 2 | 3 | 4>(() =>
    clampLevel(defaultTrack === 'soccer' ? unlockedLevels.soccer : unlockedLevels.daily)
  );

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const isCustom = selectedId === 'custom';
  const selectedTopic = isCustom ? undefined : getFreeTalkTopic(selectedId);
  const activeTrack: TrackId = selectedTopic ? selectedTopic.track : defaultTrack;
  const canStart = isCustom ? customText.trim().length > 0 : Boolean(selectedTopic);

  const handleSelectTopic = (topicId: string) => {
    setSelectedId(topicId);
    const topic = getFreeTalkTopic(topicId);
    if (topic) {
      setLevel(clampLevel(topic.track === 'soccer' ? unlockedLevels.soccer : unlockedLevels.daily));
    }
  };

  const handleCustomChange = (value: string) => {
    setCustomText(value);
    if (value.trim()) {
      setSelectedId('custom');
    }
  };

  const handleStart = () => {
    if (!canStart) return;

    if (selectedTopic) {
      onStart({
        mode: 'free',
        track: selectedTopic.track,
        level,
        scenarioId: `free-${selectedTopic.id}-${Date.now()}`,
        title: selectedTopic.title,
        subtitle: selectedTopic.description,
        scene: selectedTopic.scene,
        role: selectedTopic.role,
        goal: selectedTopic.goal,
        keyPhrases: selectedTopic.keyPhrases,
        topic: selectedTopic.topicHint,
      });
      return;
    }

    const topicText = customText.trim().slice(0, 80);
    onStart({
      mode: 'free',
      track: defaultTrack,
      level,
      scenarioId: `free-custom-${Date.now()}`,
      title: `자유 주제: ${topicText}`,
      subtitle: '내가 고른 주제로 끝없이 이야기해요',
      scene: defaultTrack === 'soccer' ? 'pitch' : 'classroom',
      role: FREE_TALK_ROLE,
      goal: `chat freely about the student’s own topic: ${topicText}`,
      keyPhrases: [],
      topic: topicText,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-sm p-0 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="자유 프리토킹 설정"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-3xl max-h-[94vh] overflow-y-auto bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl border border-[#dfe5e1]">
        {/* Header */}
        <div className="sticky top-0 z-10 bg-white/95 backdrop-blur-sm px-5 sm:px-7 pt-5 pb-4 border-b border-[#e6ece8] flex items-start justify-between gap-4">
          <div>
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#15803d] mb-1">
              <MessagesSquare className="w-3.5 h-3.5" />
              자유 프리토킹 · FREE TALK
            </p>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#132018]">
              어떤 이야기를 나눌까요?
            </h2>
            <p className="text-xs sm:text-sm text-[#55645b] mt-1">
              정해진 대본 없이, 하고 싶은 이야기를 자유롭게 이어 가요. 한국어가 섞여도 괜찮아요!
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#55645b] hover:bg-[#f2f5f3] hover:text-[#132018] transition-colors cursor-pointer shrink-0"
            aria-label="닫기"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 sm:px-7 py-5 sm:py-6 space-y-6">
          {/* Topic grid */}
          <section className="space-y-3">
            <h3 className="text-sm font-bold text-[#132018]">1. 주제 고르기</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {FREE_TALK_TOPICS.map((topic) => {
                const active = selectedId === topic.id;
                return (
                  <button
                    key={topic.id}
                    type="button"
                    onClick={() => handleSelectTopic(topic.id)}
                    className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#15803d] ${
                      active
                        ? 'bg-[#f0fdf4] border-[#15803d] ring-2 ring-[#15803d]/30'
                        : 'bg-white border-[#dfe5e1] hover:border-[#b7c4bc] hover:bg-[#f8faf9]'
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-lg leading-none" aria-hidden="true">
                        {topic.emoji}
                      </span>
                      <span className="text-sm font-bold text-[#132018]">{topic.title}</span>
                    </div>
                    <p className="text-[11px] text-[#55645b] leading-relaxed">{topic.description}</p>
                    <p className="text-[10px] font-medium text-[#15803d] mt-1.5">{topic.titleEn}</p>
                  </button>
                );
              })}
            </div>

            <div
              className={`p-3.5 rounded-xl border transition-all ${
                isCustom
                  ? 'bg-[#f0fdf4] border-[#15803d] ring-2 ring-[#15803d]/30'
                  : 'bg-white border-[#dfe5e1]'
              }`}
            >
              <label
                htmlFor="free-talk-custom"
                className="flex items-center gap-1.5 text-xs font-semibold text-[#132018] mb-2"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#15803d]" />
                직접 주제 쓰기 (영어·한국어 모두 좋아요)
              </label>
              <input
                id="free-talk-custom"
                type="text"
                value={customText}
                onChange={(e) => handleCustomChange(e.target.value)}
                maxLength={80}
                placeholder="예: my favorite K-pop group, 어제 본 축구 경기, 장래희망…"
                className="w-full h-11 px-4 rounded-lg bg-[#f7f9f8] border border-[#d6dfd9] text-sm text-[#132018] placeholder:text-[#7b8a81] focus:outline-none focus:ring-2 focus:ring-[#15803d]"
              />
            </div>
          </section>

          {/* Level */}
          <section className="space-y-3">
            <h3 className="text-sm font-bold text-[#132018]">2. 말하기 난이도</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {LEVEL_CHOICES.map((choice) => {
                const active = level === choice.level;
                return (
                  <button
                    key={choice.level}
                    type="button"
                    onClick={() => setLevel(choice.level)}
                    className={`text-left px-3.5 py-2.5 rounded-xl border transition-all cursor-pointer ${
                      active
                        ? 'bg-[#132018] text-white border-[#132018]'
                        : 'bg-white text-[#132018] border-[#dfe5e1] hover:border-[#b7c4bc]'
                    }`}
                  >
                    <span className="block text-sm font-bold tabular-nums">{choice.label}</span>
                    <span
                      className={`block text-[11px] mt-0.5 ${
                        active ? 'text-white/80' : 'text-[#55645b]'
                      }`}
                    >
                      {choice.hint}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Voice */}
          {onSelectVoice && (
            <section className="space-y-3">
              <h3 className="text-sm font-bold text-[#132018]">3. 함께 이야기할 선생님 · 코치님</h3>
              <VoicePicker
                selectedVoice={selectedVoice}
                onSelectVoice={onSelectVoice}
                compact
              />
              <p className="text-[11px] text-[#55645b]">
                지금은 {activeTrack === 'soccer' ? '축구 영어' : '실생활'} 분위기의 배경으로 대화가 시작돼요.
              </p>
            </section>
          )}
        </div>

        {/* Footer */}
        <div className="sticky bottom-0 bg-white/95 backdrop-blur-sm px-5 sm:px-7 py-4 border-t border-[#e6ece8] flex items-center justify-between gap-3">
          <p className="text-xs text-[#55645b] hidden sm:block">
            {selectedTopic
              ? `선택한 주제: ${selectedTopic.title}`
              : isCustom && customText.trim()
                ? `선택한 주제: ${customText.trim()}`
                : '주제를 고르거나 직접 써 주세요'}
          </p>
          <button
            type="button"
            onClick={handleStart}
            disabled={!canStart}
            className="inline-flex items-center justify-center gap-2 h-12 px-6 rounded-xl bg-[#15803d] hover:bg-[#166534] disabled:opacity-45 disabled:cursor-not-allowed text-white text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ml-auto"
          >
            자유 대화 시작하기
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

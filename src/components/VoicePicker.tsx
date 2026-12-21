import { useState } from 'react';
import { Check, Volume2, Square } from 'lucide-react';
import { VOICE_OPTIONS } from '../data/voices';
import { prefetchTeacherVoice, speakWithTeacherVoice, stopSpeaking } from '../lib/audio';
import type { VoiceId } from '../types';

interface VoicePickerProps {
  selectedVoice: VoiceId;
  onSelectVoice: (voiceId: VoiceId) => void;
  compact?: boolean;
}

export function VoicePicker({ selectedVoice, onSelectVoice, compact = false }: VoicePickerProps) {
  const [playingId, setPlayingId] = useState<VoiceId | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handlePreview = async (e: React.MouseEvent, voiceId: VoiceId, sampleLine: string) => {
    e.stopPropagation();
    setErrorMsg(null);
    if (playingId === voiceId) {
      stopSpeaking();
      setPlayingId(null);
      return;
    }
    try {
      setPlayingId(voiceId);
      await speakWithTeacherVoice(sampleLine, voiceId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '음성을 재생하지 못했어요.');
    } finally {
      setPlayingId((prev) => (prev === voiceId ? null : prev));
    }
  };

  if (compact) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        {VOICE_OPTIONS.map((voice) => {
          const active = selectedVoice === voice.id;
          return (
            <button
              key={voice.id}
              type="button"
              onClick={() => onSelectVoice(voice.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                active
                  ? 'bg-[#132018] text-white'
                  : 'bg-white/90 text-[#132018] hover:bg-white'
              }`}
            >
              {voice.koreanTitle}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {VOICE_OPTIONS.map((voice) => {
          const isSelected = selectedVoice === voice.id;
          const isPlaying = playingId === voice.id;
          return (
            <div
              key={voice.id}
              role="button"
              tabIndex={0}
              onClick={() => onSelectVoice(voice.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectVoice(voice.id);
                }
              }}
              className={`flex flex-col justify-between p-5 rounded-xl bg-white transition-all cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#15803d] ${
                isSelected
                  ? 'ring-2 ring-[#15803d] shadow-sm'
                  : 'border border-[#dfe5e1] hover:border-[#b7c4bc]'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div>
                    <p className="text-xs text-[#55645b] font-medium mb-1">
                      {voice.recommendedFor}
                    </p>
                    <h3 className="font-display text-lg font-semibold text-[#132018]">
                      {voice.koreanTitle}
                    </h3>
                    <p className="text-xs text-[#55645b]">{voice.name}</p>
                  </div>
                  {isSelected && (
                    <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#15803d] text-white shrink-0">
                      <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
                    </span>
                  )}
                </div>
                <p className="text-sm text-[#435149] leading-relaxed mt-3">
                  {voice.description}
                </p>
              </div>

              <div className="mt-5 pt-4 border-t border-[#edf1ee] flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#55645b]">
                  {isSelected ? '선택됨' : '클릭해서 선택'}
                </span>
                <button
                  type="button"
                  onPointerEnter={() => prefetchTeacherVoice(voice.sampleLine, voice.id)}
                  onClick={(e) => handlePreview(e, voice.id, voice.sampleLine)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    isPlaying
                      ? 'bg-[#132018] text-white'
                      : 'bg-[#f2f5f3] text-[#132018] hover:bg-[#e4ebe6]'
                  }`}
                >
                  {isPlaying ? (
                    <>
                      <Square className="w-3 h-3 fill-current" />
                      정지
                    </>
                  ) : (
                    <>
                      <Volume2 className="w-3.5 h-3.5" />
                      목소리 듣기
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>
      {errorMsg && (
        <p className="mt-3 text-sm text-[#b91c1c]" role="alert">
          {errorMsg}
        </p>
      )}
    </div>
  );
}

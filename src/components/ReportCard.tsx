import { useState } from 'react';
import { Award, ArrowRight, CheckCircle2, RotateCcw, Star, Volume2 } from 'lucide-react';
import { prefetchTeacherVoice, speakWithTeacherVoice } from '../lib/audio';
import type { TestEvaluationReport, VoiceId } from '../types';

interface ReportCardProps {
  report: TestEvaluationReport;
  selectedVoice: VoiceId;
  onRetry?: () => void;
  onNextLevel?: () => void;
  onClose?: () => void;
  showActions?: boolean;
}

export function ReportCard({
  report,
  selectedVoice,
  onRetry,
  onNextLevel,
  onClose,
  showActions = true,
}: ReportCardProps) {
  const [playingLine, setPlayingLine] = useState<string | null>(null);

  const getEnglishPart = (phrase: string) => phrase.split('—')[0]?.trim() || phrase;

  const playPhrase = async (phrase: string) => {
    const englishPart = getEnglishPart(phrase);
    try {
      setPlayingLine(phrase);
      await speakWithTeacherVoice(englishPart, selectedVoice, { slow: false });
    } catch {
      // Quietly handle playback failure inside card
    } finally {
      setPlayingLine((prev) => (prev === phrase ? null : prev));
    }
  };

  const trackLabel = report.track === 'soccer' ? '실전 축구 영어' : '실생활 영어회화';
  const dateLabel = new Date(report.createdAtMs).toLocaleDateString('ko-KR', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  return (
    <article className="bg-white border border-[#dfe5e1] rounded-2xl p-6 sm:p-8 shadow-sm">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-[#edf1ee]">
        <div>
          <p className="text-xs font-medium text-[#55645b] mb-1.5">
            {trackLabel} · Lv.{report.level} 테스트 · {report.teacherName} · {dateLabel}
          </p>
          <h3 className="font-display text-2xl font-bold text-[#132018]">
            {report.passed
              ? '합격! 다음 단계로 올라갈 수 있어요'
              : '정말 멋진 도전이었어요! 한 번 더 해볼까요?'}
          </h3>
        </div>

        <div className="flex items-center gap-4 shrink-0">
          <div className="text-right">
            <p className="text-xs text-[#55645b]">종합 점수</p>
            <p className="font-display text-3xl font-bold text-[#132018] tabular-nums">
              {report.score}점
            </p>
          </div>
          <div className="flex items-center gap-0.5" aria-label={`별 ${report.stars}개`}>
            {[1, 2, 3].map((idx) => (
              <Star
                key={idx}
                className={`w-6 h-6 ${
                  idx <= report.stars
                    ? 'text-[#d97706] fill-[#f59e0b]'
                    : 'text-[#d8e0db]'
                }`}
              />
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 py-6 border-b border-[#edf1ee]">
        <div className="bg-[#f0fdf4] rounded-xl p-5">
          <div className="flex items-center gap-2 text-[#15803d] font-semibold text-sm mb-2">
            <Award className="w-4 h-4" />
            <span>노력한 부분 칭찬</span>
          </div>
          <p className="text-sm text-[#1c3224] leading-relaxed">{report.praiseEffort}</p>
        </div>

        <div className="bg-[#eff6ff] rounded-xl p-5">
          <div className="flex items-center gap-2 text-[#1d4ed8] font-semibold text-sm mb-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>실력이 늘어난 부분</span>
          </div>
          <p className="text-sm text-[#1e3254] leading-relaxed">{report.praiseGrowth}</p>
        </div>
      </div>

      <div className="py-6 border-b border-[#edf1ee] space-y-5">
        <div>
          <h4 className="text-base font-semibold text-[#132018] mb-2">
            조금 어려워했거나 더 연습하면 좋은 부분
          </h4>
          <p className="text-sm text-[#3c4a42] leading-relaxed">{report.weakSummary}</p>
        </div>

        {report.weakFixes.length > 0 && (
          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-[#55645b]">이렇게 말해 보면 더 자연스러워요</p>
            <ul className="space-y-2">
              {report.weakFixes.map((fix, idx) => (
                <li
                  key={idx}
                  className="text-sm text-[#2c3a32] bg-[#fafbfa] border border-[#e6ebe8] rounded-lg px-4 py-3 leading-relaxed"
                >
                  {fix}
                </li>
              ))}
            </ul>
          </div>
        )}

        {report.practicePhrases.length > 0 && (
          <div className="space-y-2.5 pt-1">
            <p className="text-xs font-semibold text-[#55645b]">
              다음에 꼭 소리 내어 연습해 볼 문장 (눌러서 듣기)
            </p>
            <div className="grid grid-cols-1 gap-2">
              {report.practicePhrases.map((phrase, idx) => (
                <button
                  key={idx}
                  type="button"
                  onPointerEnter={() => prefetchTeacherVoice(getEnglishPart(phrase), selectedVoice)}
                  onClick={() => playPhrase(phrase)}
                  className="flex items-center justify-between gap-3 text-left px-4 py-3 rounded-lg bg-[#f7f8f6] hover:bg-[#edf2ee] transition-colors cursor-pointer"
                >
                  <span className="text-sm font-medium text-[#132018]">{phrase}</span>
                  <Volume2
                    className={`w-4 h-4 shrink-0 ${
                      playingLine === phrase ? 'text-[#15803d]' : 'text-[#55645b]'
                    }`}
                  />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="pt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <p className="text-sm font-medium text-[#34443b] leading-relaxed">
          “{report.teacherClosing}”
        </p>

        {showActions && (
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#132018] bg-[#f2f5f3] hover:bg-[#e5ece7] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                다시 연습하기
              </button>
            )}
            {report.passed && onNextLevel && (
              <button
                type="button"
                onClick={onNextLevel}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#15803d] hover:bg-[#166534] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                다음 단계로 이동
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
            {onClose && !onNextLevel && (
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-[#132018] hover:bg-[#1f3326] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                목록으로 돌아가기
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Mic,
  Send,
  Square,
  Turtle,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { SCENE_CATALOG, getVoiceById } from '../data/voices';
import {
  speakWithTeacherVoice,
  stopSpeaking,
  transcribeAudioBlob,
} from '../lib/audio';
import type {
  ChatTurn,
  KeyPhrase,
  SceneId,
  SuggestionOption,
  TestEvaluationReport,
  TrackId,
  VoiceId,
} from '../types';
import { VoicePicker } from './VoicePicker';
import { ReportCard } from './ReportCard';

export interface ActiveSessionConfig {
  mode: 'roleplay' | 'test';
  track: TrackId;
  level: 1 | 2 | 3 | 4;
  scenarioId: string;
  title: string;
  subtitle: string;
  scene: SceneId;
  role: string;
  goal: string;
  keyPhrases: KeyPhrase[];
}

interface ConversationStageProps {
  session: ActiveSessionConfig;
  selectedVoice: VoiceId;
  nickname: string;
  onSelectVoice: (voiceId: VoiceId) => void;
  onBack: () => void;
  onScenarioCompleted: (scenarioId: string) => void;
  onTestEvaluated: (report: TestEvaluationReport) => void;
  onGoNextLevel: () => void;
}

export function ConversationStage({
  session,
  selectedVoice,
  nickname,
  onSelectVoice,
  onBack,
  onScenarioCompleted,
  onTestEvaluated,
  onGoNextLevel,
}: ConversationStageProps) {
  const sceneMeta = SCENE_CATALOG[session.scene] || SCENE_CATALOG.pitch;
  const voiceInfo = getVoiceById(selectedVoice);

  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [suggestions, setSuggestions] = useState<SuggestionOption[]>([]);
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [showKo, setShowKo] = useState(true);
  const [showPhrases, setShowPhrases] = useState(session.mode === 'roleplay');
  const [readyToFinish, setReadyToFinish] = useState(false);
  const [playingTurnId, setPlayingTurnId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [report, setReport] = useState<TestEvaluationReport | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedSessionRef = useRef<string>('');

  const studentTurnCount = turns.filter((t) => t.role === 'student').length;

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns, isLoading]);

  useEffect(() => {
    setImgFailed(false);
  }, [session.scene]);

  useEffect(() => {
    return () => {
      stopSpeaking();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const playText = async (turnId: string, text: string, slow = false) => {
    setErrorMsg(null);
    if (playingTurnId === turnId) {
      stopSpeaking();
      setPlayingTurnId(null);
      return;
    }
    try {
      setPlayingTurnId(turnId);
      await speakWithTeacherVoice(text, selectedVoice, { slow });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '음성을 재생하지 못했어요.');
    } finally {
      setPlayingTurnId((prev) => (prev === turnId ? null : prev));
    }
  };

  const fetchNextTeacherTurn = async (opts: {
    isStart: boolean;
    history: ChatTurn[];
    userMessage?: string;
  }) => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: session.mode,
          track: session.track,
          level: session.level,
          voiceId: selectedVoice,
          scenarioTitle: session.title,
          scenarioRole: session.role,
          scenarioGoal: session.goal,
          nickname,
          keyPhrases: session.keyPhrases.map((p) => p.en),
          history: opts.history.map((t) => ({ role: t.role, text: t.text })),
          userMessage: opts.userMessage || '',
          isStart: opts.isStart,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || '선생님 답변을 불러오지 못했어요.');
      }

      const newTurn: ChatTurn = {
        id: `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'teacher',
        text: data.reply,
        koreanMeaning: data.koreanMeaning,
        tip: data.tip,
      };
      setTurns((prev) => [...prev, newTurn]);
      setSuggestions(Array.isArray(data.suggestions) ? data.suggestions : []);
      if (data.readyToFinish) {
        setReadyToFinish(true);
      }

      if (autoSpeak && newTurn.text) {
        void playText(newTurn.id, newTurn.text, false);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '대화 연결 중 문제가 생겼어요.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (startedSessionRef.current === session.scenarioId) return;
    startedSessionRef.current = session.scenarioId;
    setTurns([]);
    setReport(null);
    setReadyToFinish(false);
    setSuggestions([]);
    void fetchNextTeacherTurn({ isStart: true, history: [] });
  }, [session.scenarioId]);

  const handleSend = async (customText?: string) => {
    const text = (customText ?? inputText).trim();
    if (!text || isLoading || isEvaluating) return;

    stopSpeaking();
    setPlayingTurnId(null);
    setInputText('');

    const studentTurn: ChatTurn = {
      id: `s-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      role: 'student',
      text,
    };
    const nextHistory = [...turns, studentTurn];
    setTurns(nextHistory);

    if (session.mode === 'roleplay' && nextHistory.filter((t) => t.role === 'student').length >= 2) {
      onScenarioCompleted(session.scenarioId);
    }

    await fetchNextTeacherTurn({
      isStart: false,
      history: nextHistory,
      userMessage: text,
    });
  };

  const toggleRecording = async () => {
    setErrorMsg(null);
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      return;
    }

    try {
      stopSpeaking();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 400) {
          setErrorMsg('목소리가 너무 짧았어요. 다시 한 번 길게 말해 주세요.');
          return;
        }
        setIsTranscribing(true);
        try {
          const text = await transcribeAudioBlob(blob);
          if (!text) {
            setErrorMsg('영어가 잘 들리지 않았어요. 조금 더 크게 말하거나 직접 입력해 주세요.');
          } else {
            await handleSend(text);
          }
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : '음성을 인식하지 못했어요.');
        } finally {
          setIsTranscribing(false);
        }
      };

      recorder.start();
      setIsRecording(true);
    } catch {
      setErrorMsg('마이크 권한을 허용하면 직접 말해서 연습할 수 있어요. 지금은 아래 문장을 누르거나 입력해 보세요!');
    }
  };

  const handleEvaluateTest = async () => {
    if (studentTurnCount === 0 || isEvaluating) return;
    stopSpeaking();
    setIsEvaluating(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          track: session.track,
          level: session.level,
          voiceId: selectedVoice,
          nickname,
          scenarioTitle: session.title,
          history: turns.map((t) => ({ role: t.role, text: t.text })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || '테스트 결과를 정리하지 못했어요.');
      }

      const fullReport: TestEvaluationReport = {
        track: session.track,
        level: session.level,
        passed: Boolean(data.passed),
        score: Number(data.score) || 75,
        stars: Number(data.stars) || 2,
        teacherName: data.teacherName || voiceInfo.name,
        praiseEffort: data.praiseEffort,
        praiseGrowth: data.praiseGrowth,
        weakSummary: data.weakSummary,
        weakFixes: Array.isArray(data.weakFixes) ? data.weakFixes : [],
        practicePhrases: Array.isArray(data.practicePhrases) ? data.practicePhrases : [],
        teacherClosing: data.teacherClosing,
        createdAtMs: Date.now(),
      };
      setReport(fullReport);
      onTestEvaluated(fullReport);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '평가 중 문제가 생겼어요.');
    } finally {
      setIsEvaluating(false);
    }
  };

  const handleRestartTest = () => {
    stopSpeaking();
    setReport(null);
    setTurns([]);
    setReadyToFinish(false);
    startedSessionRef.current = session.scenarioId;
    void fetchNextTeacherTurn({ isStart: true, history: [] });
  };

  return (
    <section
      className="relative min-h-[calc(100vh-4rem)] w-full overflow-hidden flex flex-col"
      style={{ background: sceneMeta.gradientFallback }}
    >
      {/* Dynamic Scene Background Photograph */}
      {!imgFailed && (
        <img
          src={sceneMeta.imageUrl}
          alt={sceneMeta.label}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-500"
        />
      )}
      <div className={`absolute inset-0 ${sceneMeta.scrimClass}`} aria-hidden="true" />

      {/* Main Content Foreground */}
      <div className="relative z-10 max-w-6xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-6 flex-1 flex flex-col gap-4">
        {/* Top Stage Bar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                stopSpeaking();
                onBack();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/95 text-[#132018] text-sm font-semibold hover:bg-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              돌아가기
            </button>
            <div className="text-white min-w-0">
              <p className="text-xs text-white/80 font-medium truncate">
                {sceneMeta.label} · Lv.{session.level} ·{' '}
                {session.mode === 'test' ? '레벨업 회화 테스트' : '실전 롤플레잉'}
              </p>
              <h1 className="font-display text-lg sm:text-xl font-bold leading-tight truncate">
                {session.title}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <VoicePicker
              selectedVoice={selectedVoice}
              onSelectVoice={onSelectVoice}
              compact
            />
            <button
              type="button"
              onClick={() => setAutoSpeak((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 text-white hover:bg-white/25 text-xs font-medium backdrop-blur-sm transition-colors whitespace-nowrap cursor-pointer"
            >
              {autoSpeak ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              자동 듣기 {autoSpeak ? '켜짐' : '꺼짐'}
            </button>
            <button
              type="button"
              onClick={() => setShowKo((prev) => !prev)}
              className="px-3 py-1.5 rounded-lg bg-white/15 text-white hover:bg-white/25 text-xs font-medium backdrop-blur-sm transition-colors whitespace-nowrap cursor-pointer"
            >
              해석 {showKo ? '숨기기' : '보기'}
            </button>
            <button
              type="button"
              onClick={() => setShowPhrases((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 text-white hover:bg-white/25 text-xs font-medium backdrop-blur-sm transition-colors whitespace-nowrap cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" />
              핵심 표현
            </button>
          </div>
        </div>

        {/* Report View after Level-Up Test */}
        {report ? (
          <div className="my-auto py-4">
            <ReportCard
              report={report}
              selectedVoice={selectedVoice}
              onRetry={handleRestartTest}
              onNextLevel={session.level < 4 ? onGoNextLevel : undefined}
              onClose={onBack}
            />
          </div>
        ) : (
          <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* Dialogue Stage (Left / Primary) */}
            <div
              className={`${
                showPhrases ? 'lg:col-span-8' : 'lg:col-span-12'
              } flex flex-col bg-white/95 backdrop-blur-md rounded-2xl border border-white/60 shadow-lg overflow-hidden`}
            >
              {/* Messages */}
              <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4 max-h-[52vh] min-h-[300px]">
                {turns.map((turn) => {
                  const isTeacher = turn.role === 'teacher';
                  const isPlaying = playingTurnId === turn.id;
                  return (
                    <div
                      key={turn.id}
                      className={`flex flex-col ${isTeacher ? 'items-start' : 'items-end'}`}
                    >
                      <span className="text-xs font-medium text-[#55645b] mb-1 px-1">
                        {isTeacher ? `${voiceInfo.koreanTitle} (${voiceInfo.name})` : nickname}
                      </span>

                      <div
                        className={`max-w-[88%] sm:max-w-[78%] rounded-2xl px-4 py-3.5 ${
                          isTeacher
                            ? 'bg-[#f4f7f5] text-[#132018] border border-[#dfe5e1]'
                            : session.track === 'soccer'
                              ? 'bg-[#15803d] text-white'
                              : 'bg-[#1d4ed8] text-white'
                        }`}
                      >
                        <p className="text-base font-medium leading-snug">{turn.text}</p>
                        {isTeacher && showKo && turn.koreanMeaning && (
                          <p className="text-sm text-[#4a5950] mt-1.5 leading-snug">
                            {turn.koreanMeaning}
                          </p>
                        )}
                        {isTeacher && (
                          <div className="flex flex-wrap items-center gap-2 mt-2.5 pt-2 border-t border-[#e1e8e3]">
                            <button
                              type="button"
                              onClick={() => playText(turn.id, turn.text, false)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                                isPlaying
                                  ? 'bg-[#132018] text-white'
                                  : 'bg-white text-[#132018] border border-[#d6dfd9] hover:bg-[#edf2ee]'
                              }`}
                            >
                              {isPlaying ? (
                                <>
                                  <Square className="w-3 h-3 fill-current" />
                                  멈춤
                                </>
                              ) : (
                                <>
                                  <Volume2 className="w-3.5 h-3.5" />
                                  듣기
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => playText(`${turn.id}-slow`, turn.text, true)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-white text-[#3c4b42] border border-[#d6dfd9] hover:bg-[#edf2ee] transition-colors cursor-pointer"
                            >
                              <Turtle className="w-3.5 h-3.5" />
                              천천히
                            </button>
                          </div>
                        )}
                      </div>

                      {isTeacher && turn.tip && (
                        <p className="text-xs text-[#4b5b52] mt-1.5 px-1 max-w-[85%] leading-relaxed">
                          팁: {turn.tip}
                        </p>
                      )}
                    </div>
                  );
                })}

                {isLoading && (
                  <div className="text-sm text-[#55645b] px-2 py-2">
                    {voiceInfo.koreanTitle}이 다음 대사를 준비하고 있어요...
                  </div>
                )}

                {isTranscribing && (
                  <div className="text-sm text-[#15803d] font-medium px-2 py-2 text-right">
                    방금 한 영어 말을 정리하고 있어요...
                  </div>
                )}

                <div ref={chatEndRef} />
              </div>

              {/* Quick Suggestions */}
              {suggestions.length > 0 && !isLoading && (
                <div className="px-5 py-3 bg-[#f7f9f8] border-t border-[#e4eae6]">
                  <p className="text-xs font-medium text-[#55645b] mb-2">
                    막힐 때 눌러서 말해 볼 수 있어요
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {suggestions.map((s, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleSend(s.en)}
                        className="text-left px-3 py-2 rounded-lg bg-white border border-[#d5dfd8] hover:border-[#15803d] hover:bg-[#f0fdf4] transition-colors cursor-pointer"
                      >
                        <span className="block text-xs font-semibold text-[#132018]">{s.en}</span>
                        {showKo && <span className="block text-[11px] text-[#55645b]">{s.ko}</span>}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Input / Mic / Test Finish Bar */}
              <div className="p-4 sm:p-5 bg-white border-t border-[#dfe5e1] space-y-3">
                {errorMsg && (
                  <p className="text-xs text-[#b91c1c]" role="alert">
                    {errorMsg}
                  </p>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSend();
                  }}
                  className="flex items-center gap-2.5"
                >
                  <button
                    type="button"
                    onClick={toggleRecording}
                    disabled={isLoading || isTranscribing || isEvaluating}
                    className={`inline-flex items-center justify-center w-11 h-11 rounded-xl shrink-0 transition-colors cursor-pointer ${
                      isRecording
                        ? 'bg-[#dc2626] text-white'
                        : 'bg-[#132018] text-white hover:bg-[#1f3326]'
                    }`}
                    aria-label={isRecording ? '녹음 멈추기' : '마이크로 영어로 말하기'}
                    title={isRecording ? '녹음 멈추고 전송' : '마이크로 말하기'}
                  >
                    {isRecording ? <Square className="w-4 h-4 fill-current" /> : <Mic className="w-5 h-5" />}
                  </button>

                  <input
                    type="text"
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    placeholder={
                      isRecording
                        ? '영어로 말하고 빨간 버튼을 누르세요...'
                        : '영어로 입력하거나 왼쪽 마이크 버튼을 눌러 말해 보세요'
                    }
                    className="flex-1 min-w-0 h-11 px-4 rounded-xl bg-[#f4f7f5] border border-[#d6dfd9] text-sm text-[#132018] placeholder:text-[#708076] focus:outline-none focus:ring-2 focus:ring-[#15803d]"
                  />

                  <button
                    type="submit"
                    disabled={!inputText.trim() || isLoading || isEvaluating}
                    className="inline-flex items-center gap-1.5 h-11 px-4 rounded-xl bg-[#15803d] hover:bg-[#166534] disabled:opacity-45 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    <span className="hidden sm:inline">보내기</span>
                  </button>
                </form>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-[#55645b]">
                  <span className="tabular-nums">
                    {session.mode === 'test'
                      ? `나의 답변 ${studentTurnCount}회 · 3회 이상 대화하면 결과를 받아볼 수 있어요`
                      : `나의 답변 ${studentTurnCount}회 · 2회 이상 연습하면 완료 표시가 돼요`}
                  </span>

                  {session.mode === 'test' ? (
                    <button
                      type="button"
                      onClick={handleEvaluateTest}
                      disabled={studentTurnCount === 0 || isEvaluating || isLoading}
                      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-45 ${
                        readyToFinish || studentTurnCount >= 3
                          ? 'bg-[#b45309] text-white hover:bg-[#92400e]'
                          : 'bg-[#edf2ee] text-[#132018] hover:bg-[#dfe7e1]'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {isEvaluating ? '칭찬과 리포트 정리 중...' : '테스트 끝내고 결과 보기'}
                    </button>
                  ) : (
                    studentTurnCount >= 2 && (
                      <span className="inline-flex items-center gap-1 text-[#15803d] font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        이 장면 연습 완료!
                      </span>
                    )
                  )}
                </div>
              </div>
            </div>

            {/* Key Phrase Study Deck (Right) */}
            {showPhrases && (
              <aside className="lg:col-span-4 flex flex-col bg-white/95 backdrop-blur-md rounded-2xl border border-white/60 shadow-lg p-5 max-h-[70vh] overflow-y-auto">
                <div className="pb-3 mb-3 border-b border-[#e4eae6]">
                  <h2 className="font-display text-base font-bold text-[#132018]">
                    이 장면 핵심 표현
                  </h2>
                  <p className="text-xs text-[#55645b] mt-0.5">
                    눌러서 {voiceInfo.koreanTitle} 발음으로 듣고 따라 말해 보세요
                  </p>
                </div>

                <div className="space-y-2.5 flex-1">
                  {session.keyPhrases.map((phrase, idx) => {
                    const pKey = `kp-${idx}`;
                    const playing = playingTurnId === pKey;
                    return (
                      <div
                        key={pKey}
                        className="p-3.5 rounded-xl bg-[#f6f8f7] border border-[#e3e9e5] space-y-1.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-semibold text-[#132018] leading-snug">
                            {phrase.en}
                          </p>
                          <button
                            type="button"
                            onClick={() => playText(pKey, phrase.en, false)}
                            className={`p-1.5 rounded-lg shrink-0 transition-colors cursor-pointer ${
                              playing
                                ? 'bg-[#15803d] text-white'
                                : 'bg-white text-[#132018] border border-[#d6dfd9] hover:bg-[#edf2ee]'
                            }`}
                            aria-label={`${phrase.en} 듣기`}
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <p className="text-xs text-[#3b4a41]">{phrase.ko}</p>
                        <p className="text-[11px] text-[#607066]">발음: {phrase.pron}</p>
                        {phrase.context && (
                          <p className="text-[11px] text-[#15803d] font-medium">
                            상황: {phrase.context}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </aside>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Headphones,
  Lightbulb,
  Mic,
  RefreshCw,
  Send,
  Square,
  Turtle,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { SCENE_CATALOG, getVoiceById } from '../data/voices';
import {
  getVoiceEngine,
  prefetchTeacherVoice,
  setVoiceEngine,
  speakWithTeacherVoice,
  stopSpeaking,
  transcribeAudioBlob,
  warmUpBrowserVoices,
  type VoiceEngine,
} from '../lib/audio';
import {
  ChatRequestError,
  requestTeacherTurn,
  streamTeacherTurn,
  type TeacherReply,
} from '../lib/chat';
import { buildInstantOpening } from '../lib/opening';
import {
  createLiveRecognizer,
  isLiveRecognitionSupported,
  type LiveRecognizer,
} from '../lib/speech';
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
  mode: 'roleplay' | 'test' | 'free';
  track: TrackId;
  level: 1 | 2 | 3 | 4;
  scenarioId: string;
  title: string;
  subtitle: string;
  scene: SceneId;
  role: string;
  goal: string;
  keyPhrases: KeyPhrase[];
  /** English hint about the free-talk topic (free mode only). */
  topic?: string;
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

function modeLabel(mode: ActiveSessionConfig['mode']): string {
  if (mode === 'test') return '레벨업 회화 테스트';
  if (mode === 'free') return '자유 프리토킹';
  return '실전 롤플레잉';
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
  const [pendingTurnId, setPendingTurnId] = useState<string | null>(null);
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [liveHeardText, setLiveHeardText] = useState('');
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [voiceEngine, setVoiceEngineState] = useState<VoiceEngine>(() => getVoiceEngine());
  const [showKo, setShowKo] = useState(true);
  const [showPhrases, setShowPhrases] = useState(
    session.mode === 'roleplay' && session.keyPhrases.length > 0
  );
  const [suggestionsOpen, setSuggestionsOpen] = useState(session.mode !== 'free');
  const [readyToFinish, setReadyToFinish] = useState(false);
  const [playingTurnId, setPlayingTurnId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [retryAvailable, setRetryAvailable] = useState(false);
  const [report, setReport] = useState<TestEvaluationReport | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedSessionRef = useRef<string>('');
  const openingVoiceRef = useRef<VoiceId | null>(null);
  const lastRequestRef = useRef<{
    isStart: boolean;
    history: ChatTurn[];
    userMessage?: string;
  } | null>(null);
  const playingTurnRef = useRef<string | null>(null);
  const activeRequestRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const recognizerRef = useRef<LiveRecognizer | null>(null);
  const micErrorRef = useRef<string | null>(null);
  const gotFinalRef = useRef(false);

  // Live refs for values read inside async closures
  const autoSpeakRef = useRef(autoSpeak);
  autoSpeakRef.current = autoSpeak;
  const selectedVoiceRef = useRef(selectedVoice);
  selectedVoiceRef.current = selectedVoice;
  const voiceEngineRef = useRef(voiceEngine);
  voiceEngineRef.current = voiceEngine;

  const speechSupported = useMemo(() => isLiveRecognitionSupported(), []);
  const studentTurnCount = turns.filter((t) => t.role === 'student').length;
  const hasKeyPhrases = session.keyPhrases.length > 0;
  const isStreamingTurnVisible = Boolean(
    isLoading && pendingTurnId && turns.some((t) => t.id === pendingTurnId)
  );

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: pendingTurnId ? 'auto' : 'smooth' });
  }, [turns, isLoading, isTranscribing, pendingTurnId]);

  useEffect(() => {
    setImgFailed(false);
  }, [session.scene]);

  useEffect(() => {
    warmUpBrowserVoices();
    return () => {
      stopSpeaking();
      activeRequestRef.current += 1;
      abortRef.current?.abort();
      recognizerRef.current?.abort();
      recognizerRef.current = null;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const setPlayingTurn = (turnId: string | null) => {
    playingTurnRef.current = turnId;
    setPlayingTurnId(turnId);
  };

  const playText = async (turnId: string, text: string, slow = false) => {
    setErrorMsg(null);
    if (playingTurnRef.current === turnId) {
      stopSpeaking();
      setPlayingTurn(null);
      return;
    }
    try {
      setPlayingTurn(turnId);
      await speakWithTeacherVoice(text, selectedVoiceRef.current, {
        slow,
        engine: voiceEngineRef.current,
      });
    } catch (err) {
      // Auto-play blocked by the browser (e.g. before the first tap on mobile) is not an error for the user.
      const name = (err as { name?: string })?.name;
      if (name !== 'NotAllowedError') {
        setErrorMsg(err instanceof Error ? err.message : '음성을 재생하지 못했어요.');
      }
    } finally {
      if (playingTurnRef.current === turnId) setPlayingTurn(null);
    }
  };

  const toggleVoiceEngine = () => {
    const next: VoiceEngine = voiceEngine === 'fast' ? 'ai' : 'fast';
    setVoiceEngine(next);
    voiceEngineRef.current = next;
    setVoiceEngineState(next);
    stopSpeaking();
    setPlayingTurn(null);
    setErrorMsg(null);
  };

  const upsertTeacherTurn = (turnId: string, patch: Partial<ChatTurn>) => {
    setTurns((prev) => {
      const idx = prev.findIndex((t) => t.id === turnId);
      if (idx === -1) {
        return [...prev, { id: turnId, role: 'teacher', text: '', koreanMeaning: '', tip: '', ...patch }];
      }
      const next = prev.slice();
      next[idx] = { ...next[idx], ...patch };
      return next;
    });
  };

  /**
   * Shows and speaks the opening line instantly (0 ms, no network wait).
   * The AI is only asked once the student says their first line.
   */
  const startInstantOpening = (opts?: { speak?: boolean }) => {
    const voiceForOpening = selectedVoiceRef.current;
    openingVoiceRef.current = voiceForOpening;
    abortRef.current?.abort();
    activeRequestRef.current += 1;
    const opening = buildInstantOpening({
      mode: session.mode,
      track: session.track,
      level: session.level,
      scenarioId: session.scenarioId,
      title: session.title,
      scene: session.scene,
      role: session.role,
      goal: session.goal,
      keyPhrases: session.keyPhrases,
      topic: session.topic,
      voiceId: voiceForOpening,
      nickname,
    });
    const turnId = `t-open-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setIsLoading(false);
    setPendingTurnId(null);
    setErrorMsg(null);
    setRetryAvailable(false);
    setReadyToFinish(false);
    lastRequestRef.current = null;
    setTurns([
      {
        id: turnId,
        role: 'teacher',
        text: opening.reply,
        koreanMeaning: opening.koreanMeaning,
        tip: opening.tip,
      },
    ]);
    setSuggestions(opening.suggestions);
    setSuggestionsOpen(session.mode !== 'free');
    if (opts?.speak !== false && autoSpeakRef.current && opening.reply.trim()) {
      void playText(turnId, opening.reply, false);
    }
  };

  const fetchNextTeacherTurn = async (opts: {
    isStart: boolean;
    history: ChatTurn[];
    userMessage?: string;
  }) => {
    const requestId = ++activeRequestRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    lastRequestRef.current = {
      isStart: opts.isStart,
      history: opts.history,
      userMessage: opts.userMessage,
    };

    setIsLoading(true);
    setErrorMsg(null);
    setRetryAvailable(false);

    const turnId = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setPendingTurnId(turnId);

    const payload = {
      mode: session.mode,
      track: session.track,
      level: session.level,
      voiceId: selectedVoiceRef.current,
      scenarioTitle: session.title,
      scenarioRole: session.role,
      scenarioGoal: session.goal,
      topic: session.topic || '',
      nickname,
      keyPhrases: session.keyPhrases.map((p) => p.en),
      history: opts.history.map((t) => ({ role: t.role, text: t.text })),
      userMessage: opts.userMessage || '',
      isStart: opts.isStart,
    };

    let replySpoken = false;
    const speakReply = (text: string) => {
      if (replySpoken || !autoSpeakRef.current || !text.trim()) return;
      replySpoken = true;
      void playText(turnId, text, false);
    };

    const applyFinalReply = (data: TeacherReply) => {
      if (requestId !== activeRequestRef.current) return;
      lastRequestRef.current = null;
      setRetryAvailable(false);
      const text = data.reply || '';
      upsertTeacherTurn(turnId, {
        text,
        koreanMeaning: data.koreanMeaning || '',
        tip: data.tip || '',
      });
      setSuggestions(Array.isArray(data.suggestions) ? data.suggestions : []);
      if (data.readyToFinish) setReadyToFinish(true);
      speakReply(text);
    };

    try {
      let finalReply: TeacherReply | null = null;
      try {
        finalReply = await streamTeacherTurn(
          payload,
          {
            onReplyDelta: (partial) => {
              if (requestId !== activeRequestRef.current) return;
              upsertTeacherTurn(turnId, { text: partial });
            },
            onReplyClosed: (reply) => {
              if (requestId !== activeRequestRef.current) return;
              upsertTeacherTurn(turnId, { text: reply });
              // The English line is complete: show and speak it right away while
              // the Korean meaning, tip, and suggestions are still on their way.
              speakReply(reply);
            },
          },
          { signal: controller.signal }
        );
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
        if (err instanceof ChatRequestError) throw err;
        finalReply = null;
      }

      if (requestId !== activeRequestRef.current) return;

      if (!finalReply) {
        finalReply = await requestTeacherTurn(payload, { signal: controller.signal });
      }
      if (requestId !== activeRequestRef.current) return;
      applyFinalReply(finalReply);
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      if (requestId === activeRequestRef.current) {
        const isTimeout = err instanceof ChatRequestError && err.status === 408;
        setErrorMsg(
          err instanceof Error
            ? err.message
            : '대화 연결 중 문제가 생겼어요. 다시 시도해 주세요.'
        );
        setRetryAvailable(Boolean(lastRequestRef.current) && (isTimeout || !(err instanceof ChatRequestError) || err.status >= 500));
        // Drop an empty placeholder bubble if nothing arrived.
        setTurns((prev) => prev.filter((t) => !(t.id === turnId && !t.text.trim())));
      }
    } finally {
      if (requestId === activeRequestRef.current) {
        setIsLoading(false);
        setPendingTurnId(null);
      }
    }
  };

  const handleRetryLastTurn = () => {
    const last = lastRequestRef.current;
    if (!last || isLoading) return;
    setErrorMsg(null);
    setRetryAvailable(false);
    void fetchNextTeacherTurn(last);
  };

  useEffect(() => {
    if (startedSessionRef.current === session.scenarioId) return;
    startedSessionRef.current = session.scenarioId;
    setReport(null);
    startInstantOpening({ speak: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.scenarioId]);

  // Switching the teacher/coach before the student's first reply swaps the
  // opening line instantly (0 ms) to match the new voice's tone.
  useEffect(() => {
    if (startedSessionRef.current !== session.scenarioId) return;
    if (openingVoiceRef.current === selectedVoice) return;
    if (turns.length !== 1 || turns[0].role !== 'teacher') {
      openingVoiceRef.current = selectedVoice;
      return;
    }
    openingVoiceRef.current = selectedVoice;
    const opening = buildInstantOpening({
      mode: session.mode,
      track: session.track,
      level: session.level,
      scenarioId: session.scenarioId,
      title: session.title,
      scene: session.scene,
      role: session.role,
      goal: session.goal,
      keyPhrases: session.keyPhrases,
      topic: session.topic,
      voiceId: selectedVoice,
      nickname,
    });
    stopSpeaking();
    setPlayingTurn(null);
    setTurns((prev) => {
      if (prev.length !== 1 || prev[0].role !== 'teacher') return prev;
      return [
        {
          ...prev[0],
          text: opening.reply,
          koreanMeaning: opening.koreanMeaning,
          tip: opening.tip,
        },
      ];
    });
    setSuggestions(opening.suggestions);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedVoice, turns, session.scenarioId]);

  const handleSend = async (customText?: string) => {
    const text = (customText ?? inputText).trim();
    if (!text || isLoading || isEvaluating || isTranscribing) return;

    stopSpeaking();
    setPlayingTurn(null);
    setInputText('');
    setLiveHeardText('');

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

  const startFallbackRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        mediaRecorderRef.current = null;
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

  const startLiveRecognition = () => {
    const recognizer = createLiveRecognizer({
      onInterim: (text) => setLiveHeardText(text),
      onFinal: (text) => {
        gotFinalRef.current = true;
        setIsRecording(false);
        setLiveHeardText('');
        void handleSend(text);
      },
      onError: (code) => {
        micErrorRef.current = code;
      },
      onEnd: () => {
        recognizerRef.current = null;
        setIsRecording(false);
        setLiveHeardText('');
        const errCode = micErrorRef.current;
        micErrorRef.current = null;
        if (gotFinalRef.current) return;

        if (!errCode) {
          setErrorMsg('잘 안 들렸어요. 다시 한 번 말해 주세요.');
          return;
        }
        if (errCode === 'no-speech' || errCode === 'aborted') {
          if (errCode === 'no-speech') {
            setErrorMsg('잘 안 들렸어요. 다시 한 번 말해 주세요.');
          }
          return;
        }
        if (errCode === 'not-allowed') {
          setErrorMsg('마이크 권한을 허용하면 말로 연습할 수 있어요. 브라우저 설정에서 마이크를 허용해 주세요.');
          return;
        }
        // network / service-not-allowed / language-not-supported / audio-capture / start-failed
        setErrorMsg('실시간 음성인식을 쓸 수 없어서 녹음 방식으로 바꿨어요. 영어로 말하고 빨간 버튼을 누르면 전송돼요.');
        void startFallbackRecording();
      },
    });

    if (!recognizer) {
      void startFallbackRecording();
      return;
    }

    recognizerRef.current = recognizer;
    micErrorRef.current = null;
    gotFinalRef.current = false;
    setLiveHeardText('');
    setIsRecording(true);
    recognizer.start();
  };

  const toggleRecording = () => {
    setErrorMsg(null);
    if (isRecording) {
      if (recognizerRef.current) {
        recognizerRef.current.stop();
      } else {
        mediaRecorderRef.current?.stop();
      }
      return;
    }
    if (isLoading || isTranscribing || isEvaluating) return;

    stopSpeaking();
    setPlayingTurn(null);

    if (speechSupported) {
      startLiveRecognition();
    } else {
      void startFallbackRecording();
    }
  };

  const handleEvaluateTest = async () => {
    if (studentTurnCount === 0 || isEvaluating) return;
    stopSpeaking();
    setPlayingTurn(null);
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
      const data = await res.json().catch(() => null);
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
    setPlayingTurn(null);
    setReport(null);
    startInstantOpening({ speak: true });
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
          decoding="async"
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
                {sceneMeta.label} · Lv.{session.level} · {modeLabel(session.mode)}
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
              onClick={toggleVoiceEngine}
              title={
                voiceEngine === 'fast'
                  ? '지금은 즉시 재생 음성이에요. 누르면 AI 고음질 음성으로 바뀌어요.'
                  : '지금은 AI 고음질 음성이에요. 누르면 즉시 재생 음성으로 바뀌어요.'
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 text-white hover:bg-white/25 text-xs font-medium backdrop-blur-sm transition-colors whitespace-nowrap cursor-pointer"
            >
              {voiceEngine === 'fast' ? (
                <Zap className="w-3.5 h-3.5" />
              ) : (
                <Headphones className="w-3.5 h-3.5" />
              )}
              음성 {voiceEngine === 'fast' ? '즉시' : 'AI 고음질'}
            </button>
            <button
              type="button"
              onClick={() => setShowKo((prev) => !prev)}
              className="px-3 py-1.5 rounded-lg bg-white/15 text-white hover:bg-white/25 text-xs font-medium backdrop-blur-sm transition-colors whitespace-nowrap cursor-pointer"
            >
              해석 {showKo ? '숨기기' : '보기'}
            </button>
            {hasKeyPhrases && (
              <button
                type="button"
                onClick={() => setShowPhrases((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 text-white hover:bg-white/25 text-xs font-medium backdrop-blur-sm transition-colors whitespace-nowrap cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5" />
                핵심 표현
              </button>
            )}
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
                showPhrases && hasKeyPhrases ? 'lg:col-span-8' : 'lg:col-span-12'
              } flex flex-col bg-white/95 backdrop-blur-md rounded-2xl border border-white/60 shadow-lg overflow-hidden`}
            >
              {/* Messages */}
              <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4 max-h-[52vh] min-h-[300px]">
                {turns.map((turn) => {
                  const isTeacher = turn.role === 'teacher';
                  const isPlaying = playingTurnId === turn.id;
                  const isPendingTurn = isLoading && turn.id === pendingTurnId;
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
                        <p className="text-base font-medium leading-snug">
                          {turn.text}
                          {isTeacher && isPendingTurn && (
                            <span
                              className="inline-block w-1.5 h-4 ml-1 align-middle bg-[#7b8a81] animate-pulse rounded-sm"
                              aria-hidden="true"
                            />
                          )}
                        </p>
                        {isTeacher && showKo && turn.koreanMeaning && (
                          <p className="text-sm text-[#4a5950] mt-1.5 leading-snug">
                            {turn.koreanMeaning}
                          </p>
                        )}
                        {isTeacher && turn.text.trim().length > 0 && (
                          <div className="flex flex-wrap items-center gap-2 mt-2.5 pt-2 border-t border-[#e1e8e3]">
                            <button
                              type="button"
                              disabled={isPendingTurn}
                              onPointerEnter={() =>
                                prefetchTeacherVoice(turn.text, selectedVoice)
                              }
                              onClick={() => playText(turn.id, turn.text, false)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-default ${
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
                              disabled={isPendingTurn}
                              onPointerEnter={() =>
                                prefetchTeacherVoice(turn.text, selectedVoice, { slow: true })
                              }
                              onClick={() => playText(`${turn.id}-slow`, turn.text, true)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-white text-[#3c4b42] border border-[#d6dfd9] hover:bg-[#edf2ee] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-default"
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

                {isLoading && !isStreamingTurnVisible && (
                  <div className="text-sm text-[#55645b] px-2 py-2">
                    {voiceInfo.koreanTitle}이 다음 대사를 준비하고 있어요...
                  </div>
                )}

                {isRecording && speechSupported && (
                  <div className="flex flex-col items-end gap-1 px-1">
                    <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-[#15803d] text-white text-sm font-medium max-w-[88%]">
                      <Mic className="w-3.5 h-3.5 shrink-0 animate-pulse" />
                      <span className="break-words">
                        {liveHeardText ? `“${liveHeardText}”` : '듣고 있어요… 영어로 말해 보세요!'}
                      </span>
                    </div>
                    <span className="text-[11px] text-white/85">
                      말을 마치면 자동으로 전송돼요 · 멈추려면 마이크 버튼
                    </span>
                  </div>
                )}

                {isTranscribing && (
                  <div className="text-sm text-[#15803d] font-medium px-2 py-2 text-right">
                    방금 한 영어 말을 정리하고 있어요...
                  </div>
                )}

                <div ref={chatEndRef} />
              </div>

              {/* Quick Suggestions (collapsible — never in the way of speaking freely) */}
              {suggestions.length > 0 && !isLoading && (
                <div className="px-5 py-2.5 bg-[#f7f9f8] border-t border-[#e4eae6]">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setSuggestionsOpen((prev) => !prev)}
                      aria-expanded={suggestionsOpen}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#55645b] hover:text-[#132018] transition-colors cursor-pointer"
                    >
                      <Lightbulb className="w-3.5 h-3.5 text-[#b45309]" />
                      {suggestionsOpen ? '추천 답변 접기' : '막힐 때 참고할 표현 보기'}
                      {!suggestionsOpen && <span className="text-[#8a9890]">({suggestions.length})</span>}
                      {suggestionsOpen ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                    {suggestionsOpen && (
                      <span className="text-[11px] text-[#7b8a81] hidden sm:inline">
                        하고 싶은 말이 있으면 그냥 말해도 돼요!
                      </span>
                    )}
                  </div>
                  {suggestionsOpen && (
                    <div className="flex flex-wrap gap-2 mt-2">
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
                  )}
                </div>
              )}

              {/* Input / Mic / Test Finish Bar */}
              <div className="p-4 sm:p-5 bg-white border-t border-[#dfe5e1] space-y-3">
                {errorMsg && (
                  <div className="flex flex-wrap items-center gap-2" role="alert">
                    <p className="text-xs text-[#b91c1c]">{errorMsg}</p>
                    {retryAvailable && (
                      <button
                        type="button"
                        onClick={handleRetryLastTurn}
                        disabled={isLoading}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#b91c1c] text-white text-xs font-semibold hover:bg-[#991b1b] disabled:opacity-45 transition-colors cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        다시 시도
                      </button>
                    )}
                  </div>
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
                    className={`inline-flex items-center justify-center w-11 h-11 rounded-xl shrink-0 transition-colors cursor-pointer disabled:opacity-45 ${
                      isRecording
                        ? 'bg-[#dc2626] text-white'
                        : 'bg-[#132018] text-white hover:bg-[#1f3326]'
                    }`}
                    aria-label={isRecording ? '말하기 멈추기' : '마이크로 영어로 말하기'}
                    title={
                      isRecording
                        ? '말하기 멈추기'
                        : speechSupported
                          ? '마이크로 말하기 (실시간 인식)'
                          : '마이크로 말하기'
                    }
                  >
                    {isRecording ? <Square className="w-4 h-4 fill-current" /> : <Mic className="w-5 h-5" />}
                  </button>

                  <input
                    type="text"
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    placeholder={
                      isRecording
                        ? speechSupported
                          ? liveHeardText || '영어로 말해 보세요… 말을 마치면 자동 전송돼요'
                          : '영어로 말하고 빨간 버튼을 누르세요...'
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
                      : session.mode === 'free'
                        ? `자유 프리토킹 · 나의 답변 ${studentTurnCount}회 · 하고 싶은 만큼 계속 이야기해요`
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
                  ) : session.mode === 'roleplay' && studentTurnCount >= 2 ? (
                    <span className="inline-flex items-center gap-1 text-[#15803d] font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      이 장면 연습 완료!
                    </span>
                  ) : null}
                </div>
              </div>
            </div>

            {/* Key Phrase Study Deck (Right) */}
            {showPhrases && hasKeyPhrases && (
              <aside className="lg:col-span-4 flex flex-col bg-white/95 backdrop-blur-md rounded-2xl border border-white/60 shadow-lg p-5 max-h-[70vh] overflow-y-auto">
                <div className="pb-3 mb-3 border-b border-[#e4eae6]">
                  <h2 className="font-display text-base font-bold text-[#132018]">
                    {session.mode === 'free' ? '이 주제에 쓰기 좋은 표현' : '이 장면 핵심 표현'}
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
                            onPointerEnter={() => prefetchTeacherVoice(phrase.en, selectedVoice)}
                            onFocus={() => prefetchTeacherVoice(phrase.en, selectedVoice)}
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

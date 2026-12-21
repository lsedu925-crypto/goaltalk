import { useEffect, useState } from 'react';
import { ArrowRight, Award, Cloud, Edit3, Check, MessagesSquare } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Header, type AppView } from './components/Header';
import { VoicePicker } from './components/VoicePicker';
import { TrackView } from './components/TrackView';
import { FreeTalkSetup } from './components/FreeTalkSetup';
import {
  ConversationStage,
  type ActiveSessionConfig,
} from './components/ConversationStage';
import { ReportCard } from './components/ReportCard';
import { TRACK_INFO } from './data/curriculum';
import { getVoiceById } from './data/voices';
import {
  auth,
  loadOrCreateProfile,
  loadTestReports,
  onAuthStateChanged,
  saveTestReport,
  signInWithGoogle,
  signOutUser,
  updateProfileCompletedScenario,
  updateProfileNickname,
  updateProfileUnlockedLevel,
  updateProfileVoice,
  type User,
} from './lib/firebase';
import type { TestEvaluationReport, TrackId, VoiceId } from './types';

const LOCAL_STORAGE_KEY = 'goaltalk_guest_state_v1';

interface LocalState {
  nickname: string;
  selectedVoice: VoiceId;
  dailyUnlockedLevel: number;
  soccerUnlockedLevel: number;
  completedScenarios: string[];
  totalSessions: number;
  reports: TestEvaluationReport[];
}

const DEFAULT_LOCAL: LocalState = {
  nickname: '동현',
  selectedVoice: 'Puck',
  dailyUnlockedLevel: 1,
  soccerUnlockedLevel: 1,
  completedScenarios: [],
  totalSessions: 0,
  reports: [],
};

function readLocalState(): LocalState {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return DEFAULT_LOCAL;
    const parsed = JSON.parse(raw);
    const rawNick = typeof parsed.nickname === 'string' ? parsed.nickname.trim() : '';
    const safeNick =
      rawNick && rawNick !== '승은' && rawNick !== '유스 선수' ? rawNick : '동현';
    return {
      nickname: safeNick,
      selectedVoice:
        parsed.selectedVoice === 'Kore' ||
        parsed.selectedVoice === 'Puck' ||
        parsed.selectedVoice === 'Zephyr' ||
        parsed.selectedVoice === 'Fenrir'
          ? parsed.selectedVoice
          : 'Puck',
      dailyUnlockedLevel: Math.min(4, Math.max(1, Number(parsed.dailyUnlockedLevel) || 1)),
      soccerUnlockedLevel: Math.min(4, Math.max(1, Number(parsed.soccerUnlockedLevel) || 1)),
      completedScenarios: Array.isArray(parsed.completedScenarios)
        ? parsed.completedScenarios.filter((x: unknown): x is string => typeof x === 'string')
        : [],
      totalSessions: Math.max(0, Number(parsed.totalSessions) || 0),
      reports: Array.isArray(parsed.reports) ? parsed.reports : [],
    };
  } catch {
    return DEFAULT_LOCAL;
  }
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [view, setView] = useState<AppView>('home');
  const [lastTrack, setLastTrack] = useState<TrackId>('soccer');

  const [nickname, setNickname] = useState(DEFAULT_LOCAL.nickname);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(DEFAULT_LOCAL.nickname);

  const [selectedVoice, setSelectedVoice] = useState<VoiceId>(DEFAULT_LOCAL.selectedVoice);
  const [dailyUnlockedLevel, setDailyUnlockedLevel] = useState(1);
  const [soccerUnlockedLevel, setSoccerUnlockedLevel] = useState(1);
  const [completedScenarios, setCompletedScenarios] = useState<string[]>([]);
  const [totalSessions, setTotalSessions] = useState(0);
  const [reports, setReports] = useState<TestEvaluationReport[]>([]);
  const [activeSession, setActiveSession] = useState<ActiveSessionConfig | null>(null);
  const [freeTalkOpen, setFreeTalkOpen] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Hydrate guest local state immediately for zero-latency entry
  useEffect(() => {
    const saved = readLocalState();
    setNickname(saved.nickname);
    setNameDraft(saved.nickname);
    setSelectedVoice(saved.selectedVoice);
    setDailyUnlockedLevel(saved.dailyUnlockedLevel);
    setSoccerUnlockedLevel(saved.soccerUnlockedLevel);
    setCompletedScenarios(saved.completedScenarios);
    setTotalSessions(saved.totalSessions);
    setReports(saved.reports);
  }, []);

  // Persist guest state locally when not signed in
  useEffect(() => {
    if (user) return;
    try {
      const payload: LocalState = {
        nickname,
        selectedVoice,
        dailyUnlockedLevel,
        soccerUnlockedLevel,
        completedScenarios,
        totalSessions,
        reports: reports.slice(0, 20),
      };
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota issues
    }
  }, [
    user,
    nickname,
    selectedVoice,
    dailyUnlockedLevel,
    soccerUnlockedLevel,
    completedScenarios,
    totalSessions,
    reports,
  ]);

  // Listen to Firebase Auth state and load cloud data
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        try {
          const fallbackName = '동현';
          const profile = await loadOrCreateProfile(currentUser.uid, fallbackName);
          const resolvedNick =
            profile.nickname &&
            !profile.nickname.includes('승은') &&
            profile.nickname !== '유스 선수'
              ? profile.nickname
              : '동현';
          if (resolvedNick !== profile.nickname) {
            void updateProfileNickname(currentUser.uid, resolvedNick);
          }
          setNickname(resolvedNick);
          setNameDraft(resolvedNick);
          setSelectedVoice(profile.selectedVoice);
          setDailyUnlockedLevel(profile.dailyUnlockedLevel);
          setSoccerUnlockedLevel(profile.soccerUnlockedLevel);
          setCompletedScenarios(profile.completedScenarios);
          setTotalSessions(profile.totalSessions);

          const cloudReports = await loadTestReports(currentUser.uid);
          setReports(cloudReports);
        } catch (err) {
          console.error('Failed to sync profile:', err);
          setStatusNotice('클라우드 기록을 불러오는 중 잠시 문제가 생겼어요.');
        }
      }
      setAuthLoading(false);
    });
    return unsubscribe;
  }, []);

  const handleSignIn = async () => {
    setStatusNotice(null);
    setAuthLoading(true);
    try {
      await signInWithGoogle();
    } catch {
      setStatusNotice('로그인이 취소되었거나 연결되지 않았어요. 언제든 다시 시도할 수 있어요.');
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOutUser();
      setStatusNotice('로그아웃되었어요.');
    } catch {
      setStatusNotice('로그아웃 중 문제가 생겼어요.');
    }
  };

  const handleSelectVoice = async (voiceId: VoiceId) => {
    setSelectedVoice(voiceId);
    if (user) {
      try {
        await updateProfileVoice(user.uid, voiceId);
      } catch (err) {
        console.error(err);
      }
    }
  };

  const handleSaveNickname = async () => {
    const cleaned = nameDraft.trim().slice(0, 20) || '동현';
    setNickname(cleaned);
    setNameDraft(cleaned);
    setEditingName(false);
    if (user) {
      try {
        await updateProfileNickname(user.uid, cleaned);
      } catch (err) {
        console.error(err);
      }
    }
  };

  const handleScenarioCompleted = async (scenarioId: string) => {
    if (completedScenarios.includes(scenarioId)) return;
    const nextCompleted = [...completedScenarios, scenarioId].slice(0, 40);
    const nextSessions = totalSessions + 1;
    setCompletedScenarios(nextCompleted);
    setTotalSessions(nextSessions);
    if (user) {
      try {
        await updateProfileCompletedScenario(user.uid, nextCompleted, nextSessions);
      } catch (err) {
        console.error(err);
      }
    }
  };

  const handleTestEvaluated = async (report: TestEvaluationReport) => {
    const nextSessions = totalSessions + 1;
    setTotalSessions(nextSessions);

    let savedId = `local-${Date.now()}`;
    if (user) {
      try {
        savedId = await saveTestReport(user.uid, {
          track: report.track,
          level: report.level,
          passed: report.passed,
          score: report.score,
          stars: report.stars,
          teacherName: report.teacherName,
          praiseEffort: report.praiseEffort,
          praiseGrowth: report.praiseGrowth,
          weakSummary: report.weakSummary,
          weakFixes: report.weakFixes,
          practicePhrases: report.practicePhrases,
          teacherClosing: report.teacherClosing,
        });
      } catch (err) {
        console.error(err);
      }
    }

    setReports((prev) => [{ ...report, id: savedId }, ...prev].slice(0, 30));

    if (report.passed && report.level < 4) {
      const targetNext = report.level + 1;
      if (report.track === 'daily' && targetNext > dailyUnlockedLevel) {
        setDailyUnlockedLevel(targetNext);
        if (user) {
          void updateProfileUnlockedLevel(user.uid, 'daily', targetNext);
        }
      } else if (report.track === 'soccer' && targetNext > soccerUnlockedLevel) {
        setSoccerUnlockedLevel(targetNext);
        if (user) {
          void updateProfileUnlockedLevel(user.uid, 'soccer', targetNext);
        }
      }
    }
  };

  const handleNavigate = (target: AppView) => {
    setStatusNotice(null);
    setFreeTalkOpen(false);
    if (target === 'daily' || target === 'soccer') {
      setLastTrack(target);
    }
    setActiveSession(null);
    setView(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartSession = (session: ActiveSessionConfig) => {
    setLastTrack(session.track);
    setActiveSession(session);
    setView('practice');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const voiceInfo = getVoiceById(selectedVoice);

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-[#f7f8f6] text-[#132018] flex flex-col">
        <Header
          currentView={view}
          onNavigate={handleNavigate}
          user={user}
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
          authLoading={authLoading}
        />

        {statusNotice && (
          <div className="bg-[#eff6ff] border-b border-[#bfdbfe] px-4 py-2 text-center text-xs font-medium text-[#1e3a8a]">
            {statusNotice}
          </div>
        )}

        {view === 'practice' && activeSession ? (
          <ConversationStage
            session={activeSession}
            selectedVoice={selectedVoice}
            nickname={nickname}
            onSelectVoice={handleSelectVoice}
            onBack={() => handleNavigate(activeSession.track)}
            onScenarioCompleted={handleScenarioCompleted}
            onTestEvaluated={handleTestEvaluated}
            onGoNextLevel={() => handleNavigate(activeSession.track)}
          />
        ) : view === 'daily' ? (
          <TrackView
            track="daily"
            unlockedLevel={dailyUnlockedLevel}
            unlockedLevels={{ daily: dailyUnlockedLevel, soccer: soccerUnlockedLevel }}
            selectedVoice={selectedVoice}
            completedScenarios={completedScenarios}
            onBackHome={() => handleNavigate('home')}
            onStartSession={handleStartSession}
            onSelectVoice={handleSelectVoice}
          />
        ) : view === 'soccer' ? (
          <TrackView
            track="soccer"
            unlockedLevel={soccerUnlockedLevel}
            unlockedLevels={{ daily: dailyUnlockedLevel, soccer: soccerUnlockedLevel }}
            selectedVoice={selectedVoice}
            completedScenarios={completedScenarios}
            onBackHome={() => handleNavigate('home')}
            onStartSession={handleStartSession}
            onSelectVoice={handleSelectVoice}
          />
        ) : view === 'reports' ? (
          <main className="max-w-4xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8 flex-1">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#dfe5e1]">
              <div>
                <p className="text-xs font-medium text-[#55645b] mb-1">
                  {nickname}님의 학습 기록 · 총 연습 {totalSessions}회 · 테스트 리포트{' '}
                  {reports.length}건
                </p>
                <h1 className="font-display text-3xl font-bold text-[#132018]">
                  칭찬과 성장 리포트
                </h1>
              </div>

              <div className="flex items-center gap-4 text-xs text-[#55645b] tabular-nums">
                <span>실생활 Lv.{dailyUnlockedLevel}/4</span>
                <span aria-hidden="true">·</span>
                <span>축구 영어 Lv.{soccerUnlockedLevel}/4</span>
              </div>
            </div>

            {reports.length === 0 ? (
              <div className="bg-white border border-[#dfe5e1] rounded-2xl p-10 text-center space-y-4">
                <Award className="w-8 h-8 text-[#b45309] mx-auto" />
                <div className="space-y-1.5">
                  <h2 className="font-display text-xl font-bold text-[#132018]">
                    아직 받은 테스트 리포트가 없어요
                  </h2>
                  <p className="text-sm text-[#55645b] max-w-md mx-auto leading-relaxed">
                    실생활 회화나 축구 영어에서 레벨업 회화 테스트를 완료하면, 선생님과 코치님의
                    칭찬과 부족한 부분 정리가 여기에 차곡차곡 쌓여요.
                  </p>
                </div>
                <div className="flex items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => handleNavigate('daily')}
                    className="px-4 py-2.5 text-sm font-semibold text-white bg-[#1d4ed8] hover:bg-[#1e40af] rounded-lg transition-colors cursor-pointer"
                  >
                    실생활 회화 가기
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNavigate('soccer')}
                    className="px-4 py-2.5 text-sm font-semibold text-white bg-[#15803d] hover:bg-[#166534] rounded-lg transition-colors cursor-pointer"
                  >
                    축구 영어 가기
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                {reports.map((rep, idx) => (
                  <ReportCard
                    key={rep.id || `${rep.createdAtMs}-${idx}`}
                    report={rep}
                    selectedVoice={selectedVoice}
                    showActions={false}
                  />
                ))}
              </div>
            )}
          </main>
        ) : (
          /* ================= HOME HUB: TWO GRAND ENTRANCES + 4-VOICE PICKER ================= */
          <main className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-12 flex-1">
            {/* Concise Welcome Header */}
            <section className="flex flex-col md:flex-row md:items-end justify-between gap-6">
              <div className="space-y-2.5 max-w-2xl">
                <div className="flex items-center gap-2 text-xs font-medium text-[#55645b]">
                  {editingName ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleSaveNickname();
                      }}
                      className="inline-flex items-center gap-1.5"
                    >
                      <input
                        type="text"
                        value={nameDraft}
                        onChange={(e) => setNameDraft(e.target.value)}
                        maxLength={20}
                        className="px-2.5 py-1 rounded-md border border-[#b7c4bc] bg-white text-xs text-[#132018] focus:outline-none focus:ring-2 focus:ring-[#15803d]"
                        autoFocus
                      />
                      <button
                        type="submit"
                        className="p-1 rounded-md bg-[#15803d] text-white cursor-pointer"
                        aria-label="이름 저장"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    </form>
                  ) : (
                    <>
                      <span>반가워요, {nickname}님</span>
                      <button
                        type="button"
                        onClick={() => setEditingName(true)}
                        className="inline-flex items-center gap-1 text-[#15803d] hover:underline cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" />
                        이름 바꾸기
                      </button>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>선택된 선생님: {voiceInfo.koreanTitle}</span>
                </div>

                <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-[#132018] leading-[1.15]">
                  어디서 영어로 말해 볼까요?
                </h1>
                <p className="text-base text-[#4f5e55] leading-relaxed">
                  초등 2~3학년 교과서 수준부터 해외 유스 아카데미 실전 회화까지, 실제 장소
                  배경 속에서 선생님과 생생하게 연습해 봐요.
                </p>
              </div>

              <div className="flex items-center gap-6 text-sm shrink-0 border-t md:border-t-0 pt-4 md:pt-0 border-[#dfe5e1]">
                <div>
                  <p className="text-xs text-[#55645b]">완료 장면</p>
                  <p className="font-display text-2xl font-bold text-[#132018] tabular-nums">
                    {completedScenarios.length}개
                  </p>
                </div>
                <div className="h-8 w-px bg-[#dfe5e1]" aria-hidden="true" />
                <div>
                  <p className="text-xs text-[#55645b]">레벨업 리포트</p>
                  <p className="font-display text-2xl font-bold text-[#132018] tabular-nums">
                    {reports.length}건
                  </p>
                </div>
              </div>
            </section>

            {/* TWO ENTRANCE DOORS (Daily Life & Soccer Pitch) */}
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
              {(['daily', 'soccer'] as TrackId[]).map((trackId) => {
                const info = TRACK_INFO[trackId];
                const unlocked = trackId === 'daily' ? dailyUnlockedLevel : soccerUnlockedLevel;
                const isSoccer = trackId === 'soccer';
                return (
                  <button
                    key={trackId}
                    type="button"
                    onClick={() => handleNavigate(trackId)}
                    className="group relative min-h-[320px] sm:min-h-[360px] rounded-2xl overflow-hidden text-left flex flex-col justify-end p-7 sm:p-9 shadow-sm hover:shadow-xl transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#15803d]/40"
                    style={{
                      background: isSoccer
                        ? 'linear-gradient(135deg, #14532d 0%, #0f172a 100%)'
                        : 'linear-gradient(135deg, #1e3a8a 0%, #0f172a 100%)',
                    }}
                  >
                    <img
                      src={info.heroImage}
                      alt={info.title}
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover object-center group-hover:scale-[1.03] transition-transform duration-300"
                    />
                    <div
                      className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/42 to-black/15"
                      aria-hidden="true"
                    />

                    <div className="relative z-10 space-y-3">
                      <p className="text-xs font-semibold text-white/85 tabular-nums">
                        {isSoccer ? '입장 2 · 축구장 · 라커룸 · 숙소' : '입장 1 · 교실 · 카페 · 유럽 거리'} · Lv.{unlocked} / 4 진행 중
                      </p>
                      <h2 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight">
                        {info.title}
                      </h2>
                      <p className="text-sm sm:text-base text-white/90 leading-relaxed max-w-md">
                        {info.description}
                      </p>
                      <div className="pt-2 inline-flex items-center gap-2 text-sm font-semibold text-white group-hover:translate-x-1 transition-transform">
                        <span>{isSoccer ? '훈련장 입장하기' : '실생활 연습하기'}</span>
                        <ArrowRight className="w-4 h-4" />
                      </div>
                    </div>
                  </button>
                );
              })}
            </section>

            {/* FREE TALK ENTRANCE */}
            <section className="relative overflow-hidden rounded-2xl border border-[#cfe0d4] bg-gradient-to-br from-[#132018] via-[#173a27] to-[#15803d] p-6 sm:p-8 text-white shadow-sm">
              <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-5">
                <div className="space-y-2 max-w-2xl">
                  <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#bbf7d0]">
                    <MessagesSquare className="w-3.5 h-3.5" />
                    자유 프리토킹 · FREE TALK
                  </p>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
                    하고 싶은 이야기로 끝없이 수다 떨기
                  </h2>
                  <p className="text-sm sm:text-base text-white/85 leading-relaxed">
                    오늘 학교 이야기, 좋아하는 축구 선수, 유럽 여행, 나의 꿈… 주제를 고르거나 직접 적으면
                    선생님·코치님 4명 중 한 명이 대본 없이 자연스럽게 대화를 이어 가요.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setFreeTalkOpen(true)}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-white text-[#132018] hover:bg-[#f0fdf4] text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  자유 프리토킹 시작
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </section>

            {/* 4 Selectable Teacher / Coach Voices */}
            <section className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                <div>
                  <h2 className="font-display text-2xl font-bold text-[#132018]">
                    선생님 · 코치님 목소리 선택
                  </h2>
                  <p className="text-sm text-[#55645b] mt-1">
                    4명의 목소리 중 마음에 드는 선생님을 골라 미리 들어보세요. 대화할 때도 언제든 바꿀 수 있어요.
                  </p>
                </div>
              </div>
              <VoicePicker
                selectedVoice={selectedVoice}
                onSelectVoice={handleSelectVoice}
              />
            </section>

            {/* Subtle Cloud Save Callout when Guest */}
            {!user && !authLoading && (
              <section className="bg-white border border-[#dfe5e1] rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <Cloud className="w-5 h-5 text-[#1d4ed8] shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-sm font-bold text-[#132018]">
                      태블릿·휴대폰에서도 기록을 이어서 보고 싶다면?
                    </h3>
                    <p className="text-xs text-[#55645b] mt-1 leading-relaxed">
                      지금도 바로 연습할 수 있고, 구글 로그인을 하면 열린 단계와 테스트 칭찬
                      리포트가 안전하게 저장돼요.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleSignIn}
                  className="px-4 py-2.5 text-sm font-semibold text-white bg-[#132018] hover:bg-[#1f3326] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  구글로 기록 저장
                </button>
              </section>
            )}
          </main>
        )}

        {freeTalkOpen && (
          <FreeTalkSetup
            defaultTrack={lastTrack}
            unlockedLevels={{ daily: dailyUnlockedLevel, soccer: soccerUnlockedLevel }}
            selectedVoice={selectedVoice}
            onSelectVoice={handleSelectVoice}
            onStart={(session) => {
              setFreeTalkOpen(false);
              handleStartSession(session);
            }}
            onClose={() => setFreeTalkOpen(false)}
          />
        )}

        <footer className="mt-auto border-t border-[#dfe5e1] bg-white">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#55645b]">
            <span>GoalTalk · 초등 유스 축구 선수를 위한 단계별 영어회화</span>
            <button
              type="button"
              onClick={() => handleNavigate(lastTrack)}
              className="hover:text-[#132018] font-medium cursor-pointer"
            >
              최근 학습 코스로 바로 이동
            </button>
          </div>
        </footer>
      </div>
    </ErrorBoundary>
  );
}

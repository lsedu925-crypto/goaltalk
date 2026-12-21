import type { User } from '../lib/firebase';

export type AppView = 'home' | 'daily' | 'soccer' | 'reports' | 'practice';

interface HeaderProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  user: User | null;
  onSignIn: () => void;
  onSignOut: () => void;
  authLoading: boolean;
}

export function Header({
  currentView,
  onNavigate,
  user,
  onSignIn,
  onSignOut,
  authLoading,
}: HeaderProps) {
  const navItems: { id: AppView; label: string }[] = [
    { id: 'home', label: '홈' },
    { id: 'daily', label: '실생활 회화' },
    { id: 'soccer', label: '축구 영어' },
    { id: 'reports', label: '성장 리포트' },
  ];

  return (
    <header className="sticky top-0 z-40 h-16 bg-white/95 backdrop-blur-md border-b border-[#dfe5e1]">
      <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-8">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="font-display text-xl font-bold tracking-tight text-[#132018] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#15803d] rounded-sm"
        >
          GoalTalk
        </button>

        <nav className="flex items-center gap-4 sm:gap-7 overflow-x-auto no-scrollbar">
          {navItems.map((item) => {
            const active = currentView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`text-sm font-medium whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#15803d] rounded-xs ${
                  active
                    ? item.id === 'daily'
                      ? 'text-[#1d4ed8] border-[#1d4ed8]'
                      : 'text-[#15803d] border-[#15803d]'
                    : 'text-[#55645b] border-transparent hover:text-[#132018]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="shrink-0">
          {user ? (
            <button
              type="button"
              onClick={onSignOut}
              disabled={authLoading}
              className="px-3.5 py-2 text-xs sm:text-sm font-medium text-[#132018] border border-[#cfd8d2] rounded-lg hover:bg-[#f2f5f3] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              로그아웃
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              disabled={authLoading}
              className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#132018] rounded-lg hover:bg-[#1f3326] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {authLoading ? '연결 중...' : '기록 저장 로그인'}
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

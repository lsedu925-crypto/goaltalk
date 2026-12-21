import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || '화면을 표시하는 중 문제가 생겼어요.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('GoalTalk ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#f7f8f6] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#dfe5e1] rounded-2xl p-8 text-center space-y-4">
            <h1 className="font-display text-2xl font-bold text-[#132018]">
              잠시 화면이 멈췄어요
            </h1>
            <p className="text-sm text-[#55645b] leading-relaxed">
              페이지를 새로 고침하면 다시 이어서 연습할 수 있어요.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-[#15803d] rounded-lg hover:bg-[#166534] transition-colors cursor-pointer"
            >
              새로 고침
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

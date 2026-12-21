import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Workout Wise render error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[100dvh] bg-canvas text-white flex flex-col items-center justify-center px-6 text-center">
          <h1 className="text-xl font-semibold">Something interrupted your session</h1>
          <p className="text-sm text-lavender mt-2 max-w-sm">
            Your logged sets and training plan are saved locally. Reload to resume.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-6 rounded-full bg-coral px-6 py-3 text-sm font-semibold text-white"
          >
            Reload Workout Wise
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

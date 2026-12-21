import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
  title?: string;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('NotchFlow UI error:', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div
          role="alert"
          className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#0d0d12] p-6 text-center text-[#f4f4f6]"
        >
          <h1 className="text-base font-semibold">{this.props.title ?? 'NotchFlow'}</h1>
          <p className="max-w-md text-xs text-zinc-400">{this.state.error.message}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="studio-control px-4 text-xs font-semibold"
          >
            Reload
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

import { Component, type ErrorInfo, type ReactNode } from 'react';
import { panelClass, primaryButtonClass } from './ui';
import { reportError } from '../services/errorReport';

interface State {
  hasError: boolean;
}

/** Shows a tidy message instead of a blank screen when an unexpected error happens */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('NijaTask error:', error, info.componentStack);
    reportError(error);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="min-h-dvh bg-ground text-ink flex items-center justify-center p-4">
        <div className={`max-w-md text-center p-8 ${panelClass}`}>
          <h1 className="text-lg font-semibold">Something went wrong</h1>
          <p className="mt-2 text-sm text-muted">
            Reload the page. If it keeps happening, contact your mentor or the site owner.
          </p>
          <button type="button" onClick={() => window.location.assign('/')} className={`mt-5 ${primaryButtonClass}`}>
            Back to home
          </button>
        </div>
      </div>
    );
  }
}

import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  /** Shown in the message: "this screen" or "the app". */
  scope?: 'screen' | 'app';
  /** Changing this clears the error (e.g. the route), so moving to another screen recovers. */
  resetKey?: string;
}

interface State {
  error: Error | null;
}

/**
 * A crash in one part of the screen never blanks the whole app or loses books. Saved bills,
 * udhaar and the open bill are already stored on this phone, so reloading picks up where it was.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[BillFlow] screen error', error, info.componentStack);
  }

  componentDidUpdate(prev: Props) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    const app = this.props.scope === 'app';
    return (
      <div role="alert" className="mx-auto max-w-lg px-6 py-16 text-center" data-testid="error-boundary">
        <p className="eyebrow">Something went wrong</p>
        <h1 className="mt-2 font-serif text-3xl text-ink">{app ? 'BillFlow hit a problem' : 'This screen hit a problem'}</h1>
        <p className="mt-3 text-ink-2">
          Your saved bills, udhaar and the open bill are stored on this phone and are safe. Reload to continue where you left off.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button type="button" className="btn btn-primary min-h-12" onClick={() => window.location.reload()}>
            Reload
          </button>
          {!app && (
            <a className="btn btn-outline min-h-12" href="#/home" onClick={() => this.setState({ error: null })}>
              Go to Home
            </a>
          )}
        </div>
      </div>
    );
  }
}

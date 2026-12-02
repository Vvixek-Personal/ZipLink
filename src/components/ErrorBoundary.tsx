import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : 'An unexpected rendering error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="mx-auto max-w-xl px-4 py-16">
          <div className="rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-8 space-y-4 shadow-[var(--shadow)]">
            <h1 className="text-xl font-bold tracking-tight text-[var(--ink)]">
              Something went wrong displaying this page
            </h1>
            <p className="text-sm text-[var(--muted)]">
              {this.state.message || 'Please reload or return to the ZipLink home page.'}
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-[10px] bg-[var(--green)] px-4 py-2 text-xs font-semibold text-[var(--page)] hover:bg-[var(--green-hover)]"
              >
                Reload page
              </button>
              <a
                href="/"
                className="rounded-[10px] border border-[var(--line)] bg-[var(--surface)] px-4 py-2 text-xs font-semibold text-[var(--ink)] hover:border-[var(--line-strong)]"
              >
                ZipLink home
              </a>
            </div>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}

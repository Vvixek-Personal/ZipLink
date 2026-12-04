import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let displayMessage = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(displayMessage) as { error?: string; operationType?: string; path?: string };
      if (parsed && typeof parsed.error === 'string') {
        displayMessage = parsed.error.includes('Missing or insufficient permissions')
          ? 'Cloud database permissions are not active yet for this operation. Please publish firestore.rules or try again.'
          : parsed.error;
      }
    } catch {
      // Plain non-JSON error message
    }
    return { hasError: true, message: displayMessage };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('ZipLink UI Error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="page-message">
          <span className="page-message-icon">
            <AlertTriangle size={28} />
          </span>
          <h1>Something went wrong.</h1>
          <p>{this.state.message}</p>
          <button
            className="primary-button"
            onClick={() => {
              this.setState({ hasError: false, message: '' });
              window.location.href = '/';
            }}
          >
            <RotateCcw size={15} />
            Reload ZipLink
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

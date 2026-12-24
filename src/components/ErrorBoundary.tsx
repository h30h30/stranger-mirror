import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || "Unexpected rendering error.",
    };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Intentionally do not log wallet data or user session state.
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="fatal-fallback">
          <div className="fatal-card">
            <p className="eyebrow">Stranger Mirror</p>
            <h1>The interface hit an unexpected error.</h1>
            <p className="fatal-detail">{this.state.message}</p>
            <button
              type="button"
              className="btn-primary"
              onClick={() => window.location.reload()}
            >
              Reload page
            </button>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}

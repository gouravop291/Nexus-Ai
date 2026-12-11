import React from "react";
'use client';

import { ReactNode } from 'react';

type ErrorBoundaryProps = {
  children: ReactNode;
};

type ErrorBoundaryState = {
  hasError: boolean;
  error?: unknown;
  errorInfo?: unknown;
};

class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    // Update state so the next render will show the fallback UI
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      // Render fallback UI - show a recovery screen instead of black screen
      return (
        <div className="min-h-screen flex items-center justify-center text-center p-8">
          <div className="bg-gray-800/90 backdrop-blur-sm rounded-2xl p-8 max-w-md mx-auto">
            <div className="text-center">
              <div className="w-16 h-16 rounded-full bg-red-500 mx-auto mb-4 flex items-center justify-center">
                <svg className="w-8 h-8 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                  <circle cx="12" cy="12" r="10"/>
                  <line x1="15" y1="9" x2="9" y2="15"/>
                  <line x1="9" y1="9" x2="15" y2="15"/>
                </svg>
              </div>
              <h2 className="text-xl font-bold text-slate-100 mb-2">Error Recovery</h2>
              <p className="text-slate-400 mb-6">{String(this.state?.error?.message || this.state?.error || "Unknown error")}\n{String(this.state?.error?.stack || "")}</p>
              <button
                onClick={() => window.location.reload()}
                className="btn-primary"
              >
                Reload App
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function ErrorBoundaryWrapper({ children }: { children: ReactNode }) {
  return <ErrorBoundary>{children}</ErrorBoundary>;
}

export default ErrorBoundary;
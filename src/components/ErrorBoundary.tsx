import React, { Component, ErrorInfo, ReactNode } from 'react';
import { signOut } from 'firebase/auth';
import { auth } from '../lib/firebase';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
  isPermissionError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    errorMessage: '',
    isPermissionError: false,
  };

  public static getDerivedStateFromError(error: Error): State {
    const raw = error.message || 'An unexpected application error occurred.';
    let parsedMessage = raw;
    let isPermissionError = false;

    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.error === 'string') {
        parsedMessage = `${parsed.error} (${parsed.operationType || 'operation'} on ${parsed.path || 'record'})`;
        isPermissionError = parsed.error.toLowerCase().includes('permission');
      }
    } catch {
      isPermissionError = raw.toLowerCase().includes('permission');
    }

    return {
      hasError: true,
      errorMessage: parsedMessage,
      isPermissionError,
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught CTMS error:', error, errorInfo);
  }

  private handleReset = () => {
    this.setState({ hasError: false, errorMessage: '', isPermissionError: false });
  };

  private handleSignOut = async () => {
    await signOut(auth);
    this.setState({ hasError: false, errorMessage: '', isPermissionError: false });
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-slate-200 rounded-lg p-8">
            <p className="text-xs font-medium text-red-700 mb-2">
              {this.state.isPermissionError ? 'Access Verification Required' : 'Workspace Error'}
            </p>
            <h1 className="text-xl font-semibold text-slate-900 mb-3">
              Unable to complete clinical workspace request
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed mb-6 break-words">
              {this.state.errorMessage}
            </p>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={this.handleReset}
                className="px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors"
              >
                Retry Workspace
              </button>
              <button
                type="button"
                onClick={this.handleSignOut}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors"
              >
                Sign Out
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

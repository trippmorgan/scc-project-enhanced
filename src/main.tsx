// ═══════════════════════════════════════════════════════════════════════════════
// SCC SENTINEL - Perfect Browser Partner
// Main Entry Point
// ═══════════════════════════════════════════════════════════════════════════════

import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles/index.css';

// Error boundary for production
class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error?: Error }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('[Sentinel] Application error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-screen w-full items-center justify-center bg-slate-950 text-white">
          <div className="text-center space-y-4 max-w-md p-8">
            <div className="text-6xl">⚠️</div>
            <h1 className="text-2xl font-bold">SCC Sentinel Error</h1>
            <p className="text-slate-400">
              An unexpected error occurred. Please refresh the page to continue.
            </p>
            <pre className="text-xs text-rose-400 bg-slate-900 p-4 rounded-lg overflow-auto max-h-32 text-left">
              {this.state.error?.message}
            </pre>
            <button
              onClick={() => window.location.reload()}
              className="px-6 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-lg font-bold text-sm uppercase tracking-wider transition-colors"
            >
              Reload Application
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

// Initialize React app
const root = ReactDOM.createRoot(
  document.getElementById('root') as HTMLElement
);

root.render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);

// Hot Module Replacement for development
const hot = (import.meta as any).hot;
if (hot) {
  hot.accept?.();
}

// Console branding
console.log(
  `%c 🩺 SCC SENTINEL %c v2.0.0 %c`,
  'background: #6366f1; color: white; padding: 4px 8px; font-weight: bold; border-radius: 4px 0 0 4px;',
  'background: #1e293b; color: #94a3b8; padding: 4px 8px; border-radius: 0 4px 4px 0;',
  ''
);
console.log(
  '%cPerfect Browser Partner - Real-time Medical Workflow Intelligence',
  'color: #64748b; font-size: 11px;'
);

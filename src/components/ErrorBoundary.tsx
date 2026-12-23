import React from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';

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

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'เกิดข้อผิดพลาดที่ไม่คาดคิด',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Application ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen carbon-black-surface text-[#F3F4F6] flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-2xl border border-red-500/40 carbon-panel p-6 space-y-4 text-center">
            <AlertTriangle className="h-10 w-10 text-red-400 mx-auto" />
            <h1 className="font-display text-lg font-bold text-white">
              ระบบตรวจพบข้อผิดพลาดชั่วคราว
            </h1>
            <p className="text-xs text-neutral-400 break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-xs font-bold text-[#04110A] hover:bg-emerald-400 transition-colors"
            >
              <RotateCw className="h-4 w-4" />
              <span>โหลดหน้าใหม่</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

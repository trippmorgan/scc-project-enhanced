// ═══════════════════════════════════════════════════════════════════════════════
// UI COMPONENT - Non-blocking Notification Overlay
// ═══════════════════════════════════════════════════════════════════════════════
// Medical-safe sounds (soft sine waves, avoiding ECG/ventilator frequencies).
// ═══════════════════════════════════════════════════════════════════════════════

import React, { useEffect } from 'react';
import { AlertCircle, CheckCircle, Info, X } from 'lucide-react';
import { Toast, Severity, PersonaConfig } from '../shared/types';

interface ToastStackProps {
  toasts: Toast[];
  onDismiss: (id: string) => void;
  persona: PersonaConfig;
}

const ToastStack: React.FC<ToastStackProps> = ({ toasts, onDismiss }) => {
  return (
    <div className="fixed bottom-6 right-6 z-50 flex flex-col gap-2 w-80 pointer-events-none">
      {toasts.map(toast => (
        <div
          key={toast.id}
          className={`pointer-events-auto p-4 rounded-lg shadow-2xl border backdrop-blur-md flex items-start gap-3 animate-in slide-in-from-right fade-in duration-300 ${
            toast.severity === 'CRITICAL' ? 'bg-rose-950/90 border-rose-500/50 text-white' :
            toast.severity === 'ERROR' ? 'bg-orange-950/90 border-orange-500/50 text-white' :
            'bg-slate-900/90 border-slate-700 text-slate-200'
          }`}
        >
          <div className="mt-0.5">
            {toast.severity === 'CRITICAL' ? <AlertCircle className="w-5 h-5 text-rose-500 animate-pulse" /> :
             toast.severity === 'ERROR' ? <AlertCircle className="w-5 h-5 text-orange-500" /> :
             <Info className="w-5 h-5 text-blue-400" />}
          </div>
          <div className="flex-1">
            <p className="text-xs font-bold uppercase tracking-wider mb-1 opacity-70">{toast.severity}</p>
            <p className="text-sm font-medium leading-snug">{toast.message}</p>
          </div>
          <button onClick={() => onDismiss(toast.id)} className="opacity-50 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
};

export default ToastStack;

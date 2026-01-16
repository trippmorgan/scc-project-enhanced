// ═══════════════════════════════════════════════════════════════════════════════
// UI COMPONENT - Procedural Context Sidebar
// ═══════════════════════════════════════════════════════════════════════════════
// UX GOAL: High-Glanceability.
// Surgeons need to know "Is it working?" in <500ms.
// We use distinct iconography and a linear progress bar for the 19-stage lifecycle.
// ═══════════════════════════════════════════════════════════════════════════════

import React from 'react';
import {
  User, Activity, AlertTriangle, Zap, CheckCircle2,
  Circle, Clock, Radio
} from 'lucide-react';
import { PatientJourney, Prediction, PersonaConfig, SystemHealth } from '../shared/types';

interface ProcedureSidebarProps {
  currentProcedure: PatientJourney | null;
  predictions: Prediction[];
  persona: PersonaConfig;
  systemHealth: SystemHealth[];
}

const ProcedureSidebar: React.FC<ProcedureSidebarProps> = ({
  currentProcedure,
  predictions,
  persona,
  systemHealth
}) => {
  // If no procedure is active, show system health summary instead
  if (!currentProcedure) {
    return (
      <aside className="w-80 border-l border-slate-900 bg-slate-950 p-6 flex flex-col">
        <div className="mb-6">
          <h3 className="text-xs font-black text-slate-500 uppercase tracking-widest mb-4">System Status</h3>
          <div className="space-y-3">
            {systemHealth.map(sys => (
              <div key={sys.system} className="flex items-center justify-between p-3 bg-slate-900/50 border border-slate-800 rounded-lg">
                <span className="text-[10px] font-bold text-slate-400 uppercase">{sys.system.split('_')[0]}</span>
                <div className="flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full ${sys.status === 'healthy' ? 'bg-emerald-500' : 'bg-rose-500 animate-pulse'}`}></span>
                  <span className="text-[10px] font-mono text-slate-500">{sys.latency}ms</span>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="flex-1 flex flex-col items-center justify-center text-slate-700 opacity-50">
          <Activity className="w-12 h-12 mb-2" />
          <span className="text-[10px] font-bold uppercase tracking-widest">Standing By</span>
        </div>
      </aside>
    );
  }

  // Active Procedure View
  const completedCount = currentProcedure.stages.filter(s => s.status === 'complete').length;
  const progressPercent = (completedCount / currentProcedure.stages.length) * 100;

  // High Priority Predictions only
  const criticalPredictions = predictions.filter(p => p.probability > 0.6);

  return (
    <aside className="w-80 border-l border-slate-900 bg-slate-950 flex flex-col">
      {/* 1. Header: Patient Context */}
      <div className="p-6 border-b border-slate-900 bg-indigo-950/10">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2 text-rose-500">
            <Radio className="w-4 h-4 animate-pulse" />
            <span className="text-[10px] font-black uppercase tracking-widest">LIVE PROCEDURE</span>
          </div>
          <span className="text-[10px] font-mono text-slate-500">
            {new Date(Date.now() - currentProcedure.startTime).toISOString().substr(14, 5)}
          </span>
        </div>

        <div className="flex items-center gap-3 mb-4">
          <div className="p-3 bg-slate-900 rounded-full border border-slate-800">
            <User className="w-6 h-6 text-indigo-400" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-white tracking-tight">{currentProcedure.patientName || 'Unknown Patient'}</h2>
            <p className="text-[10px] font-mono text-slate-500 mt-0.5">MRN: {currentProcedure.mrn}</p>
          </div>
        </div>

        {/* Global Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex justify-between text-[9px] font-bold text-slate-500 uppercase">
            <span>Workflow Completion</span>
            <span>{Math.round(progressPercent)}%</span>
          </div>
          <div className="h-1.5 bg-slate-900 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-indigo-500 to-emerald-400 transition-all duration-500 ease-out"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
      </div>

      {/* 2. Timeline Stream */}
      <div className="flex-1 overflow-y-auto p-6 space-y-4 relative">
        <div className="absolute left-9 top-6 bottom-6 w-px bg-slate-900"></div>

        {currentProcedure.stages.map((stage, idx) => (
          <div key={idx} className={`relative flex items-center gap-4 ${stage.status === 'pending' ? 'opacity-30' : 'opacity-100'}`}>
            {/* Status Icon */}
            <div className={`z-10 w-6 h-6 rounded-full flex items-center justify-center border-2 bg-slate-950 ${
              stage.status === 'complete' ? 'border-emerald-500 text-emerald-500' :
              stage.status === 'active' ? 'border-indigo-500 text-indigo-500 animate-pulse' :
              stage.status === 'error' ? 'border-rose-500 text-rose-500' :
              'border-slate-800 text-slate-600'
            }`}>
              {stage.status === 'complete' ? <CheckCircle2 className="w-3 h-3" /> :
               stage.status === 'error' ? <AlertTriangle className="w-3 h-3" /> :
               <Circle className="w-2 h-2 fill-current" />}
            </div>

            {/* Stage Detail */}
            <div className="flex-1">
              <div className="flex justify-between items-center">
                <span className={`text-[10px] font-bold uppercase tracking-wide ${
                  stage.status === 'active' ? 'text-indigo-400' :
                  stage.status === 'error' ? 'text-rose-400' : 'text-slate-400'
                }`}>
                  {stage.stageName}
                </span>
                {stage.latency && (
                  <span className="text-[9px] font-mono text-slate-600">{stage.latency}ms</span>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* 3. Predictive Warnings */}
      {criticalPredictions.length > 0 && (
        <div className="p-4 bg-rose-950/20 border-t border-rose-900/50">
          <div className="flex items-center gap-2 text-rose-400 mb-2">
            <Zap className="w-4 h-4" />
            <span className="text-[10px] font-black uppercase tracking-widest">Risk Predicted</span>
          </div>
          <div className="space-y-2">
            {criticalPredictions.map(p => (
              <div key={p.id} className="text-[10px] text-rose-300 leading-relaxed">
                {p.reason}
              </div>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
};

export default ProcedureSidebar;

// ═══════════════════════════════════════════════════════════════════════════════
// PRESENTATION LAYER - Hybrid Interface Controller
// ═══════════════════════════════════════════════════════════════════════════════
// UX PHILOSOPHY: "Cognitive Ergonomics" for Clinical Environments.
// The UI utilizes a dark, high-contrast "Terminal" aesthetic to reduce eye strain
// in dim operating rooms while maintaining distinct semantic coloring for
// rapid status assessment (Red=Critical, Emerald=Nominal).
//
// STATE INTEGRATION:
// This component acts as a pure consumer of the `usePartnerEngine` hook.
// It decouples the UI rendering cycle from the business logic cycle, ensuring
// that heavy pattern detection algorithms do not cause frame drops in the UI.
//
// LIVE MONITORING MODE:
// The app defaults to "Always Listening" - ready to ingest telemetry the moment
// it loads. The Simulator is strictly optional for testing purposes.
// ═══════════════════════════════════════════════════════════════════════════════

import React, { useState, useMemo, useEffect } from 'react';
import {
  Terminal, Activity, BrainCircuit, ShieldCheck,
  Play, Square, Radio, Stethoscope, Waves,
  Wifi, WifiOff
} from 'lucide-react';

// Hooks providing the "Brain" of Source B
import { usePartnerEngine, useEventSimulator, usePersona } from './hooks/usePartner';
import { usePartnerStore } from './store/partnerStore';
import { PersonaMode } from './shared/types';

// Hybrid Components (Source A Style + Source B Logic)
import ToastStack from './components/ToastStack';
import ProcedureSidebar from './components/ProcedureSidebar';
import JourneyVisualization from './components/JourneyVisualization';
import EventLog from './components/EventLog';

const App: React.FC = () => {
  // 1. STATE INJECTION: Connecting to the Deterministic Engine
  const {
    alerts, toasts, systemHealth, currentProcedure,
    predictions, eventCount, dismissToast
  } = usePartnerEngine();

  const { persona, changeMode } = usePersona();
  const simulator = useEventSimulator(); // Chaos Engineering Tool (Optional)
  const store = usePartnerStore();

  // UI State for Tab Switching
  const [activeTab, setActiveTab] = useState<'monitor' | 'journey' | 'ai'>('monitor');
  const [bridgeStatus, setBridgeStatus] = useState<'connected' | 'searching'>('searching');

  // Simulate checking for the content script bridge on mount
  useEffect(() => {
    // In a real extension, this checks if the content script is alive
    const checkBridge = setTimeout(() => setBridgeStatus('connected'), 500);
    return () => clearTimeout(checkBridge);
  }, []);

  // Global severity calculation
  const globalSeverity = useMemo(() => {
    const criticalAlerts = alerts.filter(a => a.severity === 'CRITICAL' && !a.acknowledged);
    if (criticalAlerts.length > 0) return 'CRITICAL';
    if (alerts.some(a => a.severity === 'ERROR' && !a.acknowledged)) return 'ERROR';
    // If no alerts and no events recently, we are 'LISTENING'
    if (eventCount === 0) return 'LISTENING';
    return 'NOMINAL';
  }, [alerts, eventCount]);

  return (
    <div className={`flex h-screen w-full bg-slate-950 text-slate-100 font-mono overflow-hidden selection:bg-indigo-500/30 transition-colors duration-500 ${
      globalSeverity === 'CRITICAL' ? 'bg-rose-950/20' : ''
    }`}>

      {/* 2. NOTIFICATION LAYER: Non-blocking Alert Overlays */}
      <ToastStack toasts={toasts} onDismiss={dismissToast} persona={persona} />

      {/* 3. NAVIGATION RAIL: Fixed-width efficient switching */}
      <div className="w-20 flex flex-col items-center py-6 border-r border-slate-900 bg-slate-950 z-20">
        {/* Brand Identity - Pulses green when LISTENING */}
        <div className={`mb-8 p-3 rounded-xl shadow-[0_0_15px_rgba(79,70,229,0.5)] transition-all ${
          globalSeverity === 'LISTENING' ? 'bg-emerald-600/20 text-emerald-400 animate-pulse' : 'bg-indigo-600 text-white'
        }`}>
          <Stethoscope className="w-6 h-6" />
        </div>

        {/* Tab Controllers */}
        <nav className="flex flex-col gap-6 w-full px-2">
          <SidebarBtn
            icon={<Activity />}
            active={activeTab === 'monitor'}
            onClick={() => setActiveTab('monitor')}
            label="MON"
          />
          <SidebarBtn
            icon={<BrainCircuit />}
            active={activeTab === 'journey'}
            onClick={() => setActiveTab('journey')}
            label="FLOW"
          />
          <SidebarBtn
            icon={<ShieldCheck />}
            active={activeTab === 'ai'}
            onClick={() => setActiveTab('ai')}
            label="INTEL"
          />
        </nav>

        {/* Persona Context Switcher */}
        <div className="mt-auto flex flex-col gap-4 mb-4 w-full px-2">
           <div className="text-[8px] text-center font-bold text-slate-500 uppercase tracking-widest">CONTEXT</div>
           <select
             className="bg-slate-900 border border-slate-800 text-[9px] text-indigo-400 font-bold rounded px-1 py-1.5 outline-none focus:border-indigo-500 text-center uppercase cursor-pointer hover:bg-slate-800 transition-colors"
             value={persona.mode}
             onChange={(e) => changeMode(e.target.value as PersonaMode)}
           >
             <option value="clinical">CLIN</option>
             <option value="surgeon">SURG</option>
             <option value="admin">ROOT</option>
           </select>
        </div>
      </div>

      {/* 4. MAIN WORKSPACE */}
      <main className="flex-1 flex flex-col min-w-0 relative">
        {/* Telemetry Header */}
        <header className="h-14 border-b border-slate-900 flex items-center justify-between px-6 bg-slate-950/80 backdrop-blur-md z-10">
          <div className="flex items-center gap-6">
            <h1 className="font-black tracking-[0.2em] text-indigo-500 uppercase text-xs">
              SCC SENTINEL <span className="text-slate-600 font-medium ml-2">v2.1 LIVE</span>
            </h1>

            {/* Bridge Status Indicator */}
            <div className={`flex items-center gap-2 px-3 py-1 rounded-full border ${
              bridgeStatus === 'connected'
                ? 'bg-emerald-500/5 border-emerald-500/20 text-emerald-500'
                : 'bg-amber-500/5 border-amber-500/20 text-amber-500'
            }`}>
              {bridgeStatus === 'connected' ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3 animate-pulse" />}
              <span className="text-[9px] font-bold tracking-wider">
                {bridgeStatus === 'connected' ? 'BRIDGE ACTIVE' : 'SEARCHING...'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-4">
             {/* Simulator (Optional testing tool - styled secondary) */}
             <button
               onClick={simulator.isRunning ? simulator.stop : () => simulator.start(1000)}
               className={`flex items-center gap-2 px-3 py-1 rounded border text-[10px] uppercase font-bold transition-all ${
                 simulator.isRunning
                   ? 'border-rose-500 text-rose-500 bg-rose-500/10'
                   : 'border-slate-800 text-slate-500 hover:border-slate-600 hover:text-slate-300'
               }`}
             >
               {simulator.isRunning ? <Square className="w-3 h-3"/> : <Play className="w-3 h-3"/>}
               {simulator.isRunning ? 'HALT SIM' : 'TEST SIM'}
             </button>

             <div className="h-4 w-px bg-slate-800 mx-2"></div>

             {/* Global Status */}
             <div className="flex flex-col items-end">
               <span className="text-[9px] text-slate-600 font-bold uppercase tracking-wider">SYSTEM STATE</span>
               <span className={`text-sm font-mono font-black uppercase tracking-tight ${
                 globalSeverity === 'CRITICAL' ? 'text-rose-500 animate-pulse' :
                 globalSeverity === 'ERROR' ? 'text-orange-500' :
                 globalSeverity === 'LISTENING' ? 'text-emerald-400' : 'text-slate-300'
               }`}>
                 {globalSeverity}
               </span>
             </div>
          </div>
        </header>

        {/* Viewport Grid */}
        <div className="flex-1 flex overflow-hidden">

          {/* Central Data View */}
          <div className="flex-1 flex flex-col min-w-0 bg-slate-950 relative">
            {activeTab === 'monitor' && (
              // Raw Event Stream
              <EventLog
                events={store.events}
                personaMode={persona.mode}
                verbosity={persona.verbosity}
              />
            )}

            {activeTab === 'journey' && (
              // 19-Stage Correlation Map
              <div className="p-6 h-full overflow-y-auto">
                <JourneyVisualization
                  journeys={Array.from(store.journeys.values())}
                  personaMode={persona.mode}
                  verbosity={persona.verbosity}
                />
              </div>
            )}

            {activeTab === 'ai' && (
              // AI Intel Panel - Show predictions and alerts
              <div className="flex-1 p-6 overflow-auto">
                <h2 className="text-lg font-bold text-indigo-400 mb-4 uppercase tracking-wider">
                  AI Intelligence Feed
                </h2>

                {predictions.length === 0 && alerts.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-64 text-slate-700 space-y-4">
                    <BrainCircuit className="w-16 h-16 opacity-20 animate-pulse" />
                    <div className="text-center">
                      <p className="text-xs font-bold uppercase tracking-widest text-slate-600">Sentinel Intelligence Active</p>
                      <p className="text-[10px] text-slate-700 mt-2">Monitoring for Critical Patterns...</p>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {predictions.map((pred) => (
                      <div key={pred.id} className="p-4 bg-slate-900 border border-amber-500/30 rounded-lg">
                        <div className="flex items-center gap-2 mb-2">
                          <BrainCircuit className="w-4 h-4 text-amber-500" />
                          <span className="text-amber-500 font-bold text-xs uppercase">{pred.type}</span>
                          <span className="text-slate-500 text-xs ml-auto">{Math.round(pred.probability * 100)}% confidence</span>
                        </div>
                        <p className="text-sm text-slate-300">{pred.reason}</p>
                        <p className="text-xs text-slate-500 mt-2">Remediation: {pred.remediation}</p>
                      </div>
                    ))}

                    {alerts.filter(a => !a.acknowledged).map((alert) => (
                      <div key={alert.id} className={`p-4 bg-slate-900 border rounded-lg ${
                        alert.severity === 'CRITICAL' ? 'border-rose-500/50' :
                        alert.severity === 'ERROR' ? 'border-orange-500/50' :
                        'border-yellow-500/50'
                      }`}>
                        <div className="flex items-center gap-2 mb-2">
                          <ShieldCheck className={`w-4 h-4 ${
                            alert.severity === 'CRITICAL' ? 'text-rose-500' :
                            alert.severity === 'ERROR' ? 'text-orange-500' :
                            'text-yellow-500'
                          }`} />
                          <span className="font-bold text-xs uppercase">{alert.title}</span>
                        </div>
                        <p className="text-sm text-slate-300">{alert.message}</p>
                        {alert.remediation && (
                          <p className="text-xs text-emerald-400 mt-2">Fix: {alert.remediation}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Contextual Sidebar (Right) */}
          <ProcedureSidebar
            currentProcedure={currentProcedure}
            predictions={predictions}
            persona={persona}
            systemHealth={Array.from(systemHealth.values())}
          />
        </div>
      </main>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Reusable Navigation Component
// ─────────────────────────────────────────────────────────────────────────────

const SidebarBtn = ({ icon, active, onClick, label }: {
  icon: React.ReactElement;
  active: boolean;
  onClick: () => void;
  label: string;
}) => (
  <button
    onClick={onClick}
    className={`flex flex-col items-center justify-center gap-1.5 p-3 rounded-xl transition-all duration-200 group ${
      active
        ? 'bg-slate-800 text-indigo-400 shadow-inner ring-1 ring-slate-700'
        : 'text-slate-600 hover:text-slate-300 hover:bg-slate-900'
    }`}
  >
    {React.cloneElement(icon, { className: `w-5 h-5 transition-transform ${active ? 'scale-110' : 'group-hover:scale-105'}` })}
    <span className="text-[9px] font-black uppercase tracking-wider">{label}</span>
  </button>
);

export default App;

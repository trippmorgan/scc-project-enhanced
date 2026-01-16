// ═══════════════════════════════════════════════════════════════════════════════
// VISUALIZATION COMPONENT - Cross-System Flow Map
// ═══════════════════════════════════════════════════════════════════════════════
// Represents the 3-system pipeline as a directed graph.
// ═══════════════════════════════════════════════════════════════════════════════

import React from 'react';
import { PatientJourney, MedicalSystem, PersonaMode, VerbosityLevel } from '../shared/types';
import { Database, FileText, Microscope, ArrowRight, Check, X } from 'lucide-react';

interface JourneyProps {
  journeys: PatientJourney[];
  personaMode: PersonaMode;
  verbosity: VerbosityLevel;
}

const JourneyVisualization: React.FC<JourneyProps> = ({ journeys }) => {
  // We focus on the most active journey for the visualization
  const activeJourney = journeys.find(j => j.status === 'in_progress') || journeys[0];

  if (!activeJourney) return (
    <div className="h-full flex items-center justify-center text-slate-600">
      NO ACTIVE JOURNEY CONTEXT
    </div>
  );

  const getSystemStages = (sys: MedicalSystem) =>
    activeJourney.stages.filter(s => s.system === sys);

  return (
    <div className="h-full flex flex-col">
      <div className="mb-8">
        <h2 className="text-xl font-thin text-white mb-1">
          {activeJourney.mrn} <span className="text-slate-600">/</span> {activeJourney.correlationId.split('-')[0]}
        </h2>
        <div className="flex gap-4 text-[10px] text-slate-500 font-mono uppercase tracking-widest">
          <span>Start: {new Date(activeJourney.startTime).toLocaleTimeString()}</span>
          <span>Score: {activeJourney.riskScore}/100</span>
        </div>
      </div>

      {/* 3-Column Pipeline Grid */}
      <div className="grid grid-cols-3 gap-8 flex-1">
        <SystemColumn
          icon={<Database />}
          name="ATHENA EMR"
          stages={getSystemStages(MedicalSystem.ATHENA)}
          color="text-blue-400"
          borderColor="border-blue-500/20"
        />
        <SystemColumn
          icon={<FileText />}
          name="PLAUD AI"
          stages={getSystemStages(MedicalSystem.PLAUD)}
          color="text-purple-400"
          borderColor="border-purple-500/20"
        />
        <SystemColumn
          icon={<Microscope />}
          name="COMMAND CENTER"
          stages={getSystemStages(MedicalSystem.SCC)}
          color="text-emerald-400"
          borderColor="border-emerald-500/20"
        />
      </div>
    </div>
  );
};

const SystemColumn = ({ icon, name, stages, color, borderColor }: any) => (
  <div className={`flex flex-col h-full bg-slate-900/30 rounded-2xl border ${borderColor} overflow-hidden`}>
    {/* Header */}
    <div className="p-4 border-b border-slate-900 bg-slate-900/50 flex items-center gap-3">
      <div className={`${color} opacity-80`}>
        {React.cloneElement(icon, { className: "w-5 h-5" })}
      </div>
      <span className={`text-[10px] font-black uppercase tracking-widest ${color}`}>{name}</span>
    </div>

    {/* Stage List */}
    <div className="p-4 space-y-3 overflow-y-auto">
      {stages.map((stage: any, i: number) => (
        <div key={i} className={`relative p-3 rounded-lg border flex items-center justify-between ${
          stage.status === 'complete' ? 'bg-slate-800/50 border-slate-800 opacity-50' :
          stage.status === 'active' ? `bg-slate-800 border-${color.split('-')[1]}-500/50 shadow-lg scale-105` :
          stage.status === 'error' ? 'bg-rose-900/20 border-rose-500/50' :
          'bg-transparent border-slate-900 opacity-30'
        }`}>
          <span className="text-[10px] font-bold text-slate-300 uppercase">{stage.stageName}</span>

          {stage.status === 'complete' && <Check className="w-3 h-3 text-emerald-500" />}
          {stage.status === 'error' && <X className="w-3 h-3 text-rose-500" />}
          {stage.status === 'active' && <div className={`w-2 h-2 rounded-full ${color.replace('text', 'bg')} animate-pulse`} />}
        </div>
      ))}
    </div>
  </div>
);

export default JourneyVisualization;

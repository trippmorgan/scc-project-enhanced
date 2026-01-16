// ═══════════════════════════════════════════════════════════════════════════════
// DATA VISUALIZATION - Telemetry Stream
// ═══════════════════════════════════════════════════════════════════════════════
// VISUAL DESIGN:
// Emulates a raw TTY (Teletype) interface. High density, monospaced font,
// and color-coding restricted to status indicators to maximize data density.
//
// OPTIMIZATION:
// Uses CSS-based containment for scrolling performance.
// ═══════════════════════════════════════════════════════════════════════════════

import React, { useMemo } from 'react';
import { DebugEvent, PersonaMode, VerbosityLevel, LogType } from '../shared/types';
import {
  Database, FileText, Microscope, AlertOctagon,
  XCircle, AlertTriangle, Info, Hash
} from 'lucide-react';

interface EventLogProps {
  events: DebugEvent[];
  personaMode: PersonaMode;
  verbosity: VerbosityLevel;
}

const EventLog: React.FC<EventLogProps> = ({ events, personaMode }) => {

  // Filter logic: In 'Surgeon' mode, we suppress noise (INFO/DEBUG logs)
  // to prevent cognitive overload during active procedures.
  const filteredEvents = useMemo(() => {
    if (personaMode === 'surgeon') {
      return events.filter(e => e.status === 'CRITICAL' || e.status === 'FAILURE');
    }
    return events;
  }, [events, personaMode]);

  return (
    <div className="h-full flex flex-col font-mono text-[10px] bg-slate-950">
      {/* Stream Header */}
      <div className="px-6 py-3 border-b border-slate-900 bg-slate-900/50 flex justify-between items-center sticky top-0 z-10 backdrop-blur-sm">
        <span className="text-slate-500 font-bold uppercase tracking-wider">Live Stream</span>
        <span className="px-2 py-0.5 bg-indigo-500/10 border border-indigo-500/20 rounded text-indigo-400 font-bold">
          BUFFER: {filteredEvents.length}
        </span>
      </div>

      {/* Scrollable Container */}
      <div className="overflow-y-auto flex-1 scrollbar-hide p-0">
        {filteredEvents.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-32 text-slate-600">
            <Info className="w-8 h-8 mb-2 opacity-30" />
            <p className="text-xs uppercase tracking-wider">Awaiting telemetry...</p>
          </div>
        ) : (
          filteredEvents.map((event) => {
            // Dynamic Styling based on Severity
            const isCritical = event.status === 'CRITICAL' || event.severity === 'CRITICAL';
            const isError = event.status === 'FAILURE' || event.severity === 'ERROR' ||
              (typeof event.status === 'number' && event.status >= 500);

            let rowClass = "border-b border-slate-900 hover:bg-slate-900/40 transition-colors flex items-center gap-4 px-6 py-2 relative group";
            if (isCritical) rowClass += " bg-rose-950/10";

            return (
              <div key={event.id} className={rowClass}>
                {/* Severity Sidebar */}
                <div className={`absolute left-0 top-0 bottom-0 w-0.5 ${
                  isCritical ? 'bg-rose-500' : isError ? 'bg-orange-500' : 'bg-slate-800'
                }`} />

                {/* Timestamp */}
                <span className="text-slate-600 font-mono w-14 shrink-0">
                  {new Date(event.timestamp).toLocaleTimeString([], { hour12: false, second: '2-digit', minute:'2-digit' })}
                </span>

                {/* System Icon */}
                <div className="w-6 shrink-0 flex justify-center opacity-50">
                  {event.system?.includes('athena') ? <Database className="w-3.5 h-3.5 text-blue-400" /> :
                   event.system?.includes('plaud') ? <FileText className="w-3.5 h-3.5 text-purple-400" /> :
                   <Microscope className="w-3.5 h-3.5 text-emerald-400" />}
                </div>

                {/* Event Type Badge */}
                <span className="px-2 py-0.5 rounded border border-slate-800 bg-slate-900/50 text-[9px] font-bold text-slate-400 w-24 text-center truncate">
                  {event.type || event.stage || 'EVENT'}
                </span>

                {/* Main Payload */}
                <span className={`flex-1 truncate font-medium ${isCritical ? 'text-rose-400' : isError ? 'text-orange-400' : 'text-slate-300'}`}>
                  {event.source || event.system}
                  <span className="ml-3 text-slate-600 font-normal">
                    {JSON.stringify(event.payload || event.metadata || {}).substring(0, 60)}...
                  </span>
                </span>

                {/* Latency Metric */}
                {(event.latency || event.latencyMs) && (
                  <div className={`flex items-center gap-1 px-2 py-0.5 rounded border ${
                    (event.latency || event.latencyMs || 0) > 500 ? 'border-amber-500/30 text-amber-500 bg-amber-500/5' : 'border-slate-800 text-slate-500'
                  }`}>
                    <Hash className="w-2.5 h-2.5" />
                    <span>{event.latency || event.latencyMs}ms</span>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export default EventLog;
